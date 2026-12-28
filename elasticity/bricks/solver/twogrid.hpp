#pragma once
// Trial-field generator only. No quantity from this file enters a proof
// without first passing the integer witness check in certificate.hpp.
#include "support.hpp"
#ifdef __AVX512F__
#include <immintrin.h>
#endif

namespace brick {
using Field = vector<double>;
constexpr double elastic = 5.0/1872.0;

inline double dot(const Field& x,const Field& y) {
    double s=0;
    #pragma omp simd reduction(+:s)
    for (int i=0; i<int(x.size()); ++i) s += x[i]*y[i];
    return s;
}

// Constant local matrix, shared by every fine cube.
using Local = array<array<double,24>,24>;
alignas(64) inline constexpr auto Afloat=[]() constexpr {
    Local b{};
    for (int i=0; i<24; ++i) for (int j=0; j<24; ++j) b[i][j]=double(A[i][j]);
    return b;
}();

inline void add_cell(const Corners& c,const double* __restrict x,double* __restrict y) {
    alignas(64) double z[24];
#ifdef __AVX512F__
    // Keep all 24 outputs in three vector registers for the entire product.
    __m512d a=_mm512_setzero_pd(),b=a,d=a;
    for (int u=0; u<8; ++u) for (int j=0; j<3; ++j) {
        auto v=_mm512_set1_pd(x[3*c[u]+j]);
        auto* row=Afloat[3*u+j].data();
        a=_mm512_fmadd_pd(v,_mm512_load_pd(row),a);
        b=_mm512_fmadd_pd(v,_mm512_load_pd(row+8),b);
        d=_mm512_fmadd_pd(v,_mm512_load_pd(row+16),d);
    }
    _mm512_store_pd(z,a);
    _mm512_store_pd(z+8,b);
    _mm512_store_pd(z+16,d);
#else
    std::fill(z,z+24,0.);
    for (int u=0; u<8; ++u) for (int j=0; j<3; ++j)
        for (int i=0; i<24; ++i) z[i]+=x[3*c[u]+j]*Afloat[3*u+j][i];
#endif
    for (int u=0; u<8; ++u) for (int j=0; j<3; ++j) y[3*c[u]+j]+=z[3*u+j];
}

inline void apply(const Mesh& mesh, const Field& x, Field& y, const Field* rhs=nullptr) {
    std::fill(y.begin(),y.end(),0.);
    for (const auto& c : mesh.cells) add_cell(c,x.data(),y.data());
    if (rhs) for (int i=0; i<3*mesh.n; ++i) y[i]=(*rhs)[i]-elastic*y[i];
    else for (int i=0; i<3*mesh.n; ++i) y[i] *= elastic;
    for (int i=3*mesh.n; i<3*mesh.n+3; ++i) y[i]=0.;
}

// Block tridiagonal Cholesky in the x direction. The first n rows hold the
// lower triangle on one cross section. The next m couple the following one.
struct Slab {
    int offset,n,m,ld;
    Field a;
    Slab(int offset,int n,int m):offset(offset),n(n),m(m),ld(n+m),a(size_t(ld)*n) {}
    double* col(int j) { return a.data()+size_t(j)*ld; }

    template <int B>
    void update(double* __restrict dst,int j,int r,int count) {
        const double* u=col(j)+r;
        double coef[B];
        for (int t=0; t<B; ++t) coef[t]=u[t*ld];
        #pragma omp simd
        for (int i=0; i<count; ++i) {
            double v=dst[i];
            for (int t=0; t<B; ++t) v-=coef[t]*u[t*ld+i];
            dst[i]=v;
        }
    }

    template <int B>
    void panel(Slab* next,int j) {
        for (int l=j; l<j+B; ++l) {
            auto* v=col(l);
            if (!(v[l]>0.)) throw std::runtime_error("coarse Cholesky pivot");
            v[l]=std::sqrt(v[l]);
            double scale=1./v[l];
            for (int i=l+1; i<ld; ++i) v[i]*=scale;
            for (int k=l+1; k<j+B; ++k) update<1>(col(k)+k,l,k,ld-k);
        }
        for (int k=j+B; k<n; ++k) update<B>(col(k)+k,j,k,ld-k);
        for (int k=0; k<m; ++k) update<B>(next->col(k)+k,j,n+k,m-k);
    }

    void factor(Slab* next) {
        int j=0;
        for (; j+8<=n; j+=8) panel<8>(next,j);
        for (; j<n; ++j) panel<1>(next,j);
    }

    void forward(double* x) {
        x+=offset;
        for (int j=0; j<n; ++j) {
            auto* v=col(j);
            double c=x[j]/v[j];
            x[j]=c;
            for (int i=j+1; i<ld; ++i) x[i] -= c*v[i];
        }
    }

    void backward(double* x) {
        x+=offset;
        for (int j=n-1; j>=0; --j) {
            auto* v=col(j);
            double sum=0.;
            #pragma omp simd reduction(+:sum)
            for (int i=j+1; i<ld; ++i) sum+=v[i]*x[i];
            x[j]=(x[j]-sum)/v[j];
        }
    }
};

inline double weight(const Point& p,int h,int u) {
    int w=1;
    for (int d=0; d<3; ++d) w *= bit(u,d) ? p[d] : h-p[d];
    return double(w)/(h*h*h);
}

// Project one fine cube stiffness onto the 8 corners of its containing
// coarse cube. The mask deletes the rows of P at held fine vertices.
inline Local project(const Point& p,int h,int held_mask) {
    double w[8][8]{};
    for (int u=0; u<8; ++u) if (!(held_mask & (1<<u))) {
        Point r{p[0]+bit(u,0),p[1]+bit(u,1),p[2]+bit(u,2)};
        for (int v=0; v<8; ++v) w[u][v]=weight(r,h,v);
    }
    Local t{},b{};
    for (int i=0; i<24; ++i) for (int j=0; j<24; ++j)
        for (int u=0; u<8; ++u) t[i][j]+=A[i][3*u+j%3]*w[u][j/3];
    for (int i=0; i<24; ++i) for (int u=0; u<8; ++u)
        for (int j=0; j<24; ++j) b[i][j]+=elastic*w[u][i/3]*t[3*u+i%3][j];
    return b;
}

// Pack the 36 lower-triangular 3-by-3 blocks in scatter order.
using Packed = array<double,324>;
inline Packed pack(const Local& B) {
    Packed out{};
    int q=0;
    for (int u=0; u<8; ++u) for (int a=0; a<3; ++a)
        for (int v=u; v<8; ++v) for (int b=0; b<3; ++b)
            out[q++]=B[3*u+a][3*v+b];
    return out;
}

struct Coarse {
    struct Entry { int dof; int num; };
    double normalize;
    vector<Entry> interp;
    vector<int> ptr;
    vector<Slab> slabs;
    Field work;

    Coarse(const Mesh& mesh,int h,bool split=true) {
        if (h<1 || h>6) throw std::invalid_argument("unsupported coarse stride");
        Support supp(mesh,h,split);
        auto& offset=supp.offset;
        int nx=int(offset.size())-2,size=offset.back();
        std::size_t entries=0;
        for (int x=0; x<nx; ++x) {
            int n=offset[x+1]-offset[x], m=offset[x+2]-offset[x+1];
            entries += size_t(n)*(n+m);
            if (entries > (1U<<25) || n>3072)
                throw std::length_error("coarse frontal storage limit");
            slabs.emplace_back(offset[x],n,m);
        }
        work.resize(size);
        ptr.reserve(mesh.n+1);
        // Interpolation weights are integer multiples of h^-3. Apply
        // the common factor for restriction and prolongation together.
        int h3=h*h*h;
        normalize=1./(h3*h3);
        vector<Corners> weights(h3);
        for (int r=0; r<h3; ++r) {
            Point t{r/(h*h),(r/h)%h,r%h};
            for (int u=0; u<8; ++u) weights[r][u]=int(weight(t,h,u)*h3+.5);
        }
        interp.reserve(8*mesh.n);
        for (int idx=0; idx<mesh.n; ++idx) {
            auto& p=mesh.nodes[idx];
            ptr.push_back(int(interp.size()));
            auto& w=weights[(p[0]%h*h+p[1]%h)*h+p[2]%h];
            for (int u=0; u<8; ++u) if (w[u]) {
                int id=supp.node[idx][u];
                if (id<0 || id>=size) throw std::logic_error("missing coarse DOF");
                interp.push_back({id,w[u]});
            }
        }
        ptr.push_back(int(interp.size()));

        // Sum fine-cell blocks in contiguous storage, then scatter once per
        // containing coarse cube and connected support signature.
        vector<int> lookup(h3*256,-1);
        vector<Packed> blocks;
        blocks.reserve(h3*3);
        int ny=(mesh.shape[1]+h-1)/h, nz=(mesh.shape[2]+h-1)/h;
        int m=int(mesh.cells.size());
        vector<int> head((nx-1)*ny*nz,-1),next(m),which(m);
        for (int e=0; e<m; ++e) {
            auto& p=mesh.origins[e];
            Point r{p[0]%h,p[1]%h,p[2]%h};
            int mask=0;
            for (int u=0; u<8; ++u) mask|=int(mesh.cells[e][u]==mesh.n)<<u;
            int key=((r[0]*h+r[1])*h+r[2])*256+mask;
            if (lookup[key]<0) {
                lookup[key]=int(blocks.size());
                blocks.push_back(pack(project(r,h,mask)));
            }
            which[e]=lookup[key];
            int b=((p[0]/h)*ny+p[1]/h)*nz+p[2]/h;
            next[e]=head[b];
            head[b]=e;
        }
        for (int start : head) while (start>=0) {
            auto& id=supp.elem[start];
            auto sum=blocks[which[start]];
            int remaining=-1;
            for (int e=next[start]; e>=0;) {
                int link=next[e];
                if (supp.elem[e]==id) {
                    const auto& w=blocks[which[e]];
                    for (int j=0; j<324; ++j) sum[j]+=w[j];
                } else {
                    next[e]=remaining;
                    remaining=e;
                }
                e=link;
            }
            int q=0;
            int x=mesh.origins[start][0]/h;
            for (int u=0; u<8; ++u) {
                auto& slab=slabs[x+bit(u,0)];
                if (id[u]<0) {
                    q+=9*(8-u);
                    continue;
                }
                for (int a=0; a<3; ++a) {
                    double* dst=slab.col(id[u]-slab.offset+a);
                    for (int v=u; v<8; ++v) {
                        if (id[v]>=0) {
                            int i=id[v]-slab.offset;
                            for (int d=0; d<3; ++d) dst[i+d]+=sum[q+d];
                        }
                        q+=3;
                    }
                }
            }
            start=remaining;
        }
        // The restriction to active nodes can make P rank deficient. This
        // shift only regularizes the proposal, leaving the fine problem intact.
        for (int x=0; x<nx; ++x) {
            auto& s=slabs[x];
            for (int j=0; j<s.n; ++j) s.col(j)[j]+=1e-12;
            s.factor(x+1<nx ? &slabs[x+1] : nullptr);
        }
    }

    void add(const Field& r,Field& z) {
        std::fill(work.begin(),work.end(),0.);
        for (int i=0; i<int(ptr.size())-1; ++i)
            for (int j=ptr[i]; j<ptr[i+1]; ++j) {
                auto [k,w]=interp[j];
                for (int a=0; a<3; ++a) work[k+a]+=w*r[3*i+a];
            }
        for (auto& s : slabs) s.forward(work.data());
        for (auto it=slabs.rbegin(); it!=slabs.rend(); ++it) it->backward(work.data());
        for (int i=0; i<int(ptr.size())-1; ++i) {
            double x=0.,y=0.,w=0.;
            for (int j=ptr[i]; j<ptr[i+1]; ++j) {
                auto [k,a]=interp[j];
                x+=a*work[k];
                y+=a*work[k+1];
                w+=a*work[k+2];
            }
            z[3*i]+=normalize*x;
            z[3*i+1]+=normalize*y;
            z[3*i+2]+=normalize*w;
        }
    }
};
} // namespace brick
