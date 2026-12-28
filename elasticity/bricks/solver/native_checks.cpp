// Standalone test translation unit. Compile separately from either shared library.
#include "certificate.hpp"
#include "proposal.cpp"
#include <cassert>
#include <iostream>
#include <random>

using namespace brick;

void check_mesh(const Mesh& m,int h,std::mt19937& rng) {
    int n=3*m.n;
    Field x(n+3),y(n+3),v(n+3),r(n+3);
    vector<I> X(n+3),Y(n+3);
    for (int i=0; i<n; ++i) x[i]=double(X[i]=int(rng()%513)-256);
    apply(m,x,y);
    assemble_exact(m,X.data(),Y.data());
    for (int i=0; i<n; ++i) assert(y[i]==elastic*double(Y[i]));
    auto proof=certify(m,x.data(),true);
    assert(proof.Q>=0 && proof.Fmin<=proof.Fmax && proof.T>=0);
    // Exercise the maximum allowed integer amplitude with alternating signs.
    for (int i=0; i<n; ++i) X[i]=(i%2 ? 1 : -1)*(I(1)<<46);
    std::fill(Y.begin(),Y.end(),0);
    assemble_exact(m,X.data(),Y.data());
    for (int i=0; i<n; ++i) assert(magnitude(Y[i])<=W(8)*472*(I(1)<<46));

    Coarse P(m,std::abs(h),h<0);
    P.add(x,v);
    apply(m,v,r,&x);
    // Multiply the residual with the independent transpose of the recorded
    // interpolation. The shifted Galerkin solve should be nearly stationary.
    vector<long double> rt(P.work.size());
    int h3=std::abs(h*h*h);
    for (int i=0; i<m.n; ++i) {
        int sum=0;
        for (int j=P.ptr[i]; j<P.ptr[i+1]; ++j) {
            auto [k,a]=P.interp[j];
            sum+=a;
            for (int l=0; l<3; ++l) rt[k+l]+=a*r[3*i+l];
        }
        assert(sum==h3);
    }
    double worst=0.;
    for (int i=0; i<int(rt.size()); ++i)
        worst=std::max(worst,std::abs(double(rt[i])-1.e-12*P.work[i])/h3);
    assert(worst<1.e-4);
}

void check_inheritance() {
    vector<unsigned char> cubes(24,1),held(63);
    std::fill(held.begin(),held.begin()+9,1);
    Field load(3*63);
    load.back()=1.;
    Mesh m(6,2,2,cubes.data(),held.data(),load.data());
    Field x(3*m.n+3),old(3*m.n+3);
    for (int i=0; i<m.n; ++i) {
        auto [a,b,c]=m.nodes[i];
        old[3*i]   = 1.+3*b-2*c;
        old[3*i+1] = 2.-3*a+c;
        old[3*i+2] =-3.+2*a-b;
    }
    inherit(m,m.free.data(),old.data(),9,x);
    assert(old==x);
    char error[256]{};
    int steps=0;
    auto t=trial_create(&m,m.free.data(),old.data(),9,.38,36.,error);
    assert(t);
    trial_run(t,2,300.,1,&steps,error);
    assert(trial_prepare(t,2,true,4.,error)==0);
    int state=trial_run(t,100,INFINITY,0,&steps,error);
    assert(state==1 && steps<100);
    trial_field(t,x.data());
    assert(certify(m,x.data(),true).Q>0);
    trial_destroy(t);
}

int main() {
    check_inheritance();
    std::mt19937 rng(53892);
    int tested=0;
    for (int step=0; step<150; ++step) {
        int nx=2+int(rng()%10),ny=2+int(rng()%8),nz=2+int(rng()%7);
        int N=(nx+1)*(ny+1)*(nz+1);
        vector<unsigned char> cells(nx*ny*nz),held(N);
        Field force(3*N);
        for (int y=0; y<ny; ++y) for (int z=0; z<nz; ++z) {
            int span=1+int(rng()%nx);
            for (int x=0; x<span; ++x) cells[(x*ny+y)*nz+z]=1;
        }
        for (int i=0; i<(ny+1)*(nz+1); ++i) held[i]=1;
        for (int i=(ny+1)*(nz+1); i<N; ++i) held[i]=(rng()%19==0);
        Mesh tmp(nx,ny,nz,cells.data(),held.data(),force.data());
        for (int i : tmp.free) for (int j=0; j<3; ++j) {
            auto f=std::ldexp(double(rng()),int(rng()%2030)-1060);
            if (rng()%3==0) force[3*i+j]=rng()%2 ? f : -f;
        }
        Mesh m(nx,ny,nz,cells.data(),held.data(),force.data());
        int h=1+step%6;
        check_mesh(m,h,rng);
        check_mesh(m,-h,rng);
        tested+=2;
    }
    std::cout<<"Native checks passed on "<<tested<<" coarse systems\n";
}
