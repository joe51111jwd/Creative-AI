// Private C ABI for the Python wrapper.
#include "certificate.hpp"
#include <cstdio>

using namespace brick;

extern "C" Mesh* brick_create(int nx,int ny,int nz, const unsigned char* cubes,
                              const unsigned char* held, const double* force,
                              int* n, char* error) noexcept {
    try {
        Mesh* m=new Mesh(nx,ny,nz,cubes,held,force);
        *n=m->n;
        return m;
    } catch (const std::exception& e) {
        std::snprintf(error,256,"%s",e.what());
        return nullptr;
    }
}

extern "C" void brick_free_nodes(const Mesh* m,int* out) noexcept {
    std::copy(m->free.begin(),m->free.end(),out);
}

extern "C" void brick_destroy(Mesh* m) noexcept { delete m; }

extern "C" int brick_certificate(const Mesh* m,const double* v,int upper,U* out,
                                 char* error) noexcept {
    try {
        auto z=certify(*m,v,upper!=0);
        int i=0;
        for (W a : {z.Q,z.Fmin,z.Fmax,z.T}) {
            out[i++]=U(a);
            out[i++]=U(a>>64);
        }
        out[i++]=U(z.s+2048);
        out[i++]=U(z.k);
        return 0;
    } catch (const std::exception& e) {
        std::snprintf(error,256,"%s",e.what());
        return -1;
    }
}
