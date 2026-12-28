// Untrusted numerical proposals. Only the separate integer checker decides.
#include "twogrid.hpp"
#include <cstdio>
#include <memory>

namespace brick {
using Vec = array<double,3>;

inline Vec cross(const Vec& a,const Vec& b) {
    return {a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]};
}

// Preserve common nodal values, and extrapolate the best-fit rigid motion
// of a known face across each new cube. The BFS parent face always qualifies.
inline void inherit(const Mesh& mesh,const int* old_id,const double* old_x,
                    int old_n,Field& x) {
    vector<int> known(mesh.n+1);
    known[mesh.n]=2;
    int j=0;
    for (int i=0; i<mesh.n; ++i) {
        while (j<old_n && old_id[j]<mesh.free[i]) ++j;
        if (j<old_n && old_id[j]==mesh.free[i]) {
            for (int a=0; a<3; ++a) x[3*i+a]=old_x[3*j+a];
            known[i]=2;
        }
    }
    for (int e : mesh.bfs) {
        auto& c=mesh.cells[e];
        int mask=0,orig=0;
        for (int u=0; u<8; ++u) {
            mask|=(known[c[u]]!=0)<<u;
            orig|=(known[c[u]]==2)<<u;
        }
        if (mask==255) continue;
        constexpr int faces[6]={0x0f,0xf0,0x33,0xcc,0x55,0xaa};
        int best=-1,dir=0;
        for (int d=0; d<6; ++d) if ((faces[d]&mask)==faces[d]) {
            int score=std::popcount(unsigned(faces[d]&orig));
            if (score>best) { best=score; dir=d; }
        }
        Vec center{.5,.5,.5},mean{},omega{};
        center[dir/2]=dir%2;
        for (int u=0; u<8; ++u) if (faces[dir]&(1<<u)) {
            Vec v{},r{};
            for (int a=0; a<3; ++a) {
                v[a]=x[3*c[u]+a];
                mean[a]+=.25*v[a];
                r[a]=bit(u,a)-center[a];
            }
            auto t=cross(r,v);
            for (int a=0; a<3; ++a) omega[a]+=t[a];
        }
        omega[dir/2]*=.5;
        for (int u=0; u<8; ++u) if (!known[c[u]]) {
            Vec r{};
            for (int a=0; a<3; ++a) r[a]=bit(u,a)-center[a];
            auto t=cross(omega,r);
            for (int a=0; a<3; ++a) x[3*c[u]+a]=mean[a]+t[a];
            known[c[u]]=1;
        }
    }
}

// Invert a block Jacobi approximation with a tunable off-diagonal weight.
// A weight of 30 is the original diagonal brick block.
struct Smooth {
    struct Block { double a,b,c,d,e,f; };
    vector<Block> inv;
    Smooth(const Mesh& mesh,double omega,double off):inv(mesh.n+1) {
        for (auto& c : mesh.cells) for (int u=0; u<8; ++u) {
            auto& b=inv[c[u]];
            int i=2*bit(u,0)-1,j=2*bit(u,1)-1,k=2*bit(u,2)-1;
            b.a+=88;
            b.b+=off*i*j;
            b.c+=off*i*k;
            b.e+=off*j*k;
        }
        for (int i=0; i<mesh.n; ++i) {
            auto [d,x,y,unused,z,unused2]=inv[i];
            double t=omega/(elastic*(d*d*d+2*x*y*z-d*(x*x+y*y+z*z)));
            inv[i]={(d*d-z*z)*t,(y*z-x*d)*t,(x*z-y*d)*t,
                    (d*d-y*y)*t,(x*y-z*d)*t,(d*d-x*x)*t};
        }
        inv[mesh.n]={};
    }
    template<bool Add>
    void apply(const Field& r,Field& z,double weight=1.) const {
        for (int i=0; i<int(inv.size()); ++i) {
            auto [a,b,c,d,e,f]=inv[i];
            double x=weight*r[3*i],y=weight*r[3*i+1],w=weight*r[3*i+2];
            z[3*i]  =(Add?z[3*i]:0.)   +a*x+b*y+c*w;
            z[3*i+1]=(Add?z[3*i+1]:0.) +b*x+d*y+e*w;
            z[3*i+2]=(Add?z[3*i+2]:0.) +c*x+e*y+f*w;
        }
    }
};

struct Trial {
    const Mesh& mesh;
    Field x,r,z,tmp,p,ap;
    Smooth smooth;
    std::unique_ptr<Coarse> coarse;
    double rho=0,energy=0,norm2=0;
    int iterations=0;
    double second=0.;
    double estimate=128.;

    Trial(const Mesh& mesh, const int* old_id, const double* old_x,int old_n,
          double omega,double off):
        mesh(mesh),x(3*mesh.n+3),r(x),z(x),tmp(x),p(x),ap(x),smooth(mesh,omega,off) {
        if (old_n) {
            inherit(mesh,old_id,old_x,old_n,x);
            apply(mesh,x,r);
        }
        for (int i=0; i<3*mesh.n; ++i) r[i]=mesh.rhs[i]-r[i];
        // Optimize along the inherited field before the first correction.
        double fx=load_work(),q=fx-dot(x,r);
        energy=2*fx-q;
        if (old_n && q>0 && std::abs(fx-q)>.05*q) {
            double scale=fx/q;
            for (int i=0; i<3*mesh.n; ++i) {
                x[i]*=scale;
                r[i]=scale*r[i]+(1-scale)*mesh.rhs[i];
            }
            energy=fx*scale;
        }
        norm2=dot(r,r);
    }

    double load_work() const {
        double t=0;
        for (auto& f : mesh.loads) t+=x[f.dof]*mesh.rhs[f.dof];
        return t;
    }

    // Cheap floating prediction of the exact transfer sum, used only to
    // decide when it may pay to call the independent integer checker.
    double proxy() const {
        struct Packet { Vec f{},m{}; };
        vector<Packet> packets(mesh.cells.size());
        for (int i=0; i<mesh.n; ++i) {
            auto& a=packets[mesh.owner[i]];
            Vec w{},rr{};
            for (int j=0; j<3; ++j) {
                w[j]=2.*mesh.nodes[i][j];
                rr[j]=r[3*i+j];
                a.f[j]+=rr[j];
            }
            auto m=cross(w,rr);
            for (int j=0; j<3; ++j) a.m[j]+=m[j];
        }
        double total=2*norm2;
        for (auto it=mesh.bfs.rbegin(); it!=mesh.bfs.rend(); ++it) {
            auto& a=packets[*it];
            auto& edge=mesh.edges[*it];
            Vec center{};
            for (int j=0; j<3; ++j) center[j]=edge.center2[j];
            auto t=cross(center,a.f);
            for (int j=0; j<3; ++j) {
                double w=a.m[j]-t[j];
                total+=w*w+a.f[j]*a.f[j];
            }
            if (edge.parent>=0) {
                auto& b=packets[edge.parent];
                for (int j=0; j<3; ++j) {
                    b.f[j]+=a.f[j];
                    b.m[j]+=a.m[j];
                }
            }
        }
        return (4.*78/5)*total;
    }

    double predicted_floor() const {
        double fx=load_work(),q=2*fx-energy;
        return q>0 ? fx*fx/q : energy;
    }

    bool ready(double limit) {
        double lo=predicted_floor();
        if (lo>=limit || norm2==0.) return true;
        double allowance=std::isfinite(limit) ? limit-energy : .049*lo;
        if (allowance<=0 || estimate*norm2>=allowance) return false;
        double cost=proxy();
        estimate=std::max(128.,.05*cost/norm2);
        return cost<allowance;
    }

    bool step() {
        smooth.apply<false>(r,z);
        if (coarse) {
            apply(mesh,z,tmp,&r);
            if (second>0.) {
                smooth.apply<true>(tmp,z,second);
                apply(mesh,z,tmp,&r);
            }
            coarse->add(tmp,z);
            apply(mesh,z,tmp,&r);
            smooth.apply<true>(tmp,z);
            if (second>0.) {
                apply(mesh,z,tmp,&r);
                smooth.apply<true>(tmp,z,second);
            }
        }
        double next=dot(r,z);
        if (!(next>0.) || !std::isfinite(next)) return false;
        double beta=rho>0 ? next/rho : 0.;
        for (int i=0; i<3*mesh.n; ++i) p[i]=z[i]+beta*p[i];
        apply(mesh,p,ap);
        double denom=dot(p,ap);
        if (!(denom>0.) || !std::isfinite(denom)) return false;
        double alpha=next/denom;
        double n2=0.;
        #pragma omp simd reduction(+:n2)
        for (int i=0; i<3*mesh.n; ++i) {
            x[i]+=alpha*p[i];
            r[i]-=alpha*ap[i];
            n2+=r[i]*r[i];
        }
        rho=next;
        energy+=alpha*rho;
        norm2=n2;
        ++iterations;
        return true;
    }
};
} // namespace brick

using namespace brick;
extern "C" Trial* trial_create(const Mesh* m,const int* old_id,const double* old_x,
                               int old_n,double omega,double off,char* error) noexcept {
    try { return new Trial(*m,old_id,old_x,old_n,omega,off); }
    catch (const std::exception& e) {
        std::snprintf(error,256,"%s",e.what());
        return nullptr;
    }
}
extern "C" int trial_prepare(Trial* t,int h,int split,double second,char* error) noexcept {
    try {
        t->coarse=std::make_unique<Coarse>(t->mesh,h,split!=0);
        t->rho=0.;
        t->second=second;
        return 0;
    } catch (const std::exception& e) {
        std::snprintf(error,256,"%s",e.what());
        return -1;
    }
}
extern "C" int trial_run(Trial* t,int count,double limit,int initially,
                          int* steps,char* error) noexcept {
    try {
        int target=t->iterations+count;
        bool short_screen=!t->coarse && count>0;
        double previous=0.;
        do {
            *steps=t->iterations;
            if (initially && t->ready(limit)) return 1;
            // If one more gain like the last one would decide a loss, give
            // the cheap screen up to four extra steps before coarse setup.
            if (short_screen && t->iterations+1==target)
                previous=t->predicted_floor();
            if (t->iterations>=target) {
                if (!short_screen || 2*t->predicted_floor()<limit+previous) return 0;
                short_screen=false;
                target+=4;
            }
            initially=1;
        } while (t->step());
        return 2;
    } catch (const std::exception& e) {
        std::snprintf(error,256,"%s",e.what());
        return -1;
    }
}
extern "C" void trial_field(Trial* t,double* out) noexcept {
    std::copy(t->x.begin(),t->x.end()-3,out);
}
extern "C" void trial_destroy(Trial* t) noexcept { delete t; }
