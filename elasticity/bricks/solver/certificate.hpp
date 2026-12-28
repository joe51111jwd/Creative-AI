#pragma once
#include "mesh.hpp"

namespace brick {
using Three = array<W,3>;

inline W magnitude(W z) { return z<0 ? -z : z; }

inline Three cross(const Point& x, const Three& y) {
    return {x[1]*y[2]-x[2]*y[1], x[2]*y[0]-x[0]*y[2], x[0]*y[1]-x[1]*y[0]};
}

inline void assemble_exact(const Mesh& mesh, const I* X, I* Y) {
    // X[3*n .. 3*n+2] is zero. Never collect held reactions into a dummy sum.
    for (auto& c : mesh.cells) {
        alignas(64) I x[24], y[24]{};
        for (int u=0; u<8; ++u) for (int a=0; a<3; ++a)
            x[3*u+a] = X[3*c[u]+a];
        for (int a=0; a<24; ++a)
            for (int b=0; b<24; ++b) y[b] += x[a]*A[a][b];
        for (int u=0; u<8; ++u) if (c[u]<mesh.n)
            for (int a=0; a<3; ++a) Y[3*c[u]+a] += y[3*u+a];
    }
}

struct Sums {
    W Q=0, Fmin=0, Fmax=0, T=0;
    int s=0, k=0;
};

// Upper bound for the squared norms of the doubled, scaled residual and its
// face resultants. All integer arithmetic. See SOLVER.md for the range proof.
inline void transfer(const Mesh& mesh, const vector<I>& g0,
                     const vector<int>& err, Sums& sums) {
    int D=*std::max_element(mesh.shape.begin(),mesh.shape.end());
    W total=0;
    for (int i=0; i<3*mesh.n; ++i) total += magnitude(g0[i])+err[i/3];
    W bound=2*D*total;
    int k=0;
    while (bound >= W(1)<<48) { bound >>= 1; ++k; }
    sums.k=k;
    W rnd=(W(1)<<k)-1;
    auto sq = [&](W x, W rad) {
        W a=(magnitude(x)+rad+rnd)>>k;
        return a*a;
    };

    struct Packet {
        Three force{}, moment2{};          // 2 x moment about the grid origin
        int err=0;                         // sum of component radii
    };
    vector<Packet> p(mesh.cells.size());
    for (int i=0; i<mesh.n; ++i) {
        auto& a=p[mesh.owner[i]];
        Three g={g0[3*i], g0[3*i+1], g0[3*i+2]};
        auto m=cross(mesh.nodes[i],g);
        for (int j=0; j<3; ++j) {
            a.force[j] += g[j];
            a.moment2[j] += 2*m[j];
            sums.T += 2*sq(g[j],err[i]);
        }
        a.err += err[i];
    }
    for (auto it=mesh.bfs.rbegin(); it!=mesh.bfs.rend(); ++it) {
        int e=*it;
        auto& a=p[e];
        auto& edge=mesh.edges[e];
        auto shift=cross(edge.center2,a.force);
        for (int j=0; j<3; ++j) {
            sums.T += sq(a.force[j],a.err);
            sums.T += sq(a.moment2[j]-shift[j],W(2)*D*a.err);
        }
        if (edge.parent>=0) {
            auto& b=p[edge.parent];
            for (int j=0; j<3; ++j) {
                b.force[j] += a.force[j];
                b.moment2[j] += a.moment2[j];
            }
            b.err += a.err;
        }
    }
}

inline Sums certify(const Mesh& mesh, const double* v, bool upper) {
    Sums sums;
    if (mesh.loads.empty()) return sums;
    int nd=3*mesh.n;
    double maxv=0;
    for (int i=0; i<nd; ++i) {
        if (!std::isfinite(v[i])) throw std::invalid_argument("nonfinite displacement");
        maxv = std::max(maxv,std::abs(v[i]));
    }
    int s=mesh.force_scale;
    if (maxv>0) s=std::min(s,53-std::ilogb(maxv));
    sums.s=s;

    // The floating proposal chooses an integer witness. Its accuracy is
    // irrelevant once the following range check succeeds.
    vector<I> x(nd+3,0), y(nd,0);
    for (int i=0; i<nd; ++i) {
        double z=std::nearbyint(std::scalbn(v[i],s)*(5.0/1872));
        if (!(std::abs(z)<=0x1p46)) throw std::overflow_error("witness scale");
        x[i]=I(z);
    }
    assemble_exact(mesh,x.data(),y.data());
    for (int i=0; i<nd; ++i) {
        sums.Q += W(x[i])*y[i];
        y[i] *= -2;
    }
    vector<int> err(mesh.n,0);
    for (auto& f : mesh.loads) {
        I l,h;
        f.bracket(s,l,h);
        int i=f.dof;
        y[i] += l+h;
        err[i/3] += int(h-l);
        sums.Fmin += W(x[i])*(x[i]>=0 ? l : h);
        sums.Fmax += W(x[i])*(x[i]>=0 ? h : l);
    }
    if (upper) transfer(mesh,y,err,sums);
    return sums;
}
} // namespace brick
