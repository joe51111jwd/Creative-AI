// Independent integer evaluation of the five BeamCert.Grid.Trial measurements.
// The Python driver only provides one cut index and signed 2^-288 field digits.
#include <algorithm>
#include <array>
#include <cstddef>
#include <cstring>
#include <gmpxx.h>
#include <string>
#include <vector>

namespace {
using Z = mpz_class;
constexpr int nx = 32, ny = 8, nz = 6, stride = 40;
constexpr int plane = (ny+1)*(nz+1)*3;
constexpr int free_size = nx*plane;
constexpr int slots = (nx+1)*plane;
constexpr int count = nx*ny*nz*6;
constexpr int at(int x, int y, int z) {
    return ((x*(ny+1)+y)*(nz+1)+z)*3;
}
constexpr int load = at(nx,ny,nz), tip = at(nx,0,0)+2, mid = at(nx/2,ny,0)+1;
static_assert(free_size == 6048 && load-plane == 6045);
static_assert(tip-plane == 5861 && mid-plane == 3004);

std::string evaluate(const unsigned char* bytes, int cut) {
    const Z D = Z(1) << 288;
    const Z wrap = Z(1) << (8*stride);
    std::vector<Z> v(slots), r(slots);
    // The first plane, all components on x=0, stays exactly zero.
    for (int j=plane; j<slots; ++j, bytes+=stride) {
        mpz_import(v[j].get_mpz_t(), stride, -1, 1, 0, 0, bytes);
        if (bytes[stride-1] & 0x80) v[j] -= wrap;
    }
    Z grad[3][3], stress[3][3], trace, frob, vm, total;
    // Iterate unit cube bases and all lexicographic permutations of axes.
    constexpr int step[3] = {plane, 3*(nz+1), 3};
    int index = 0;
    for (int x=0; x<nx; ++x)
    for (int y=0; y<ny; ++y)
    for (int z=0; z<nz; ++z) {
        std::array<int,3> path{0,1,2};
        do {
            if (index++ == cut) continue;
            int base = at(x,y,z), lo[3], hi[3];
            for (int a : path) {
                lo[a] = base;
                hi[a] = base += step[a];
                for (int j=0; j<3; ++j)
                    grad[j][a] = v[hi[a]+j] - v[lo[a]+j];
            }
            trace = grad[0][0] + grad[1][1] + grad[2][2];
            frob = 0;
            for (int j=0; j<3; ++j) {
                for (int a=0; a<3; ++a) {
                    Z& s = stress[j][a];
                    s = grad[j][a] + grad[a][j];
                    if (j == a) s += trace;
                    // Unit Lamé parameters. r accumulates 6D(f - Kv), with
                    // the applied load inserted below after scaling by 10.
                    r[lo[a]+j] += s;
                    r[hi[a]+j] -= s;
                    frob += s*s;
                }
            }
            // 2 D^2 von Mises^2 = 3 sigma:sigma - tr(sigma)^2
            // where sigma denotes the integer stress D times physical stress.
            trace = stress[0][0] + stress[1][1] + stress[2][2];
            vm = 3*frob - trace*trace;
            if (vm < 0) return {};
            total += vm*vm;
        } while (std::next_permutation(path.begin(), path.end()));
    }
    if (index != count) return {};
    Z l1 = 0, work = 0, h;
    constexpr int force20[3] = {4,2,-5};
    for (int j=plane; j<slots; ++j) {
        h = 10*r[j];
        if (j>=load && j<load+3) {
            h += 3*force20[j-load]*D;
            work += force20[j-load]*v[j];
        }
        l1 += abs(h);
    }
    // Numerators over (60D, 20D, D, D, 4D^4 * 1000^4).
    const Z regularized = total * 1000000000000UL + (Z(4) << (4*288));
    return l1.get_str() + " " + work.get_str() + " " + v[tip].get_str()
           + " " + v[mid].get_str() + " " + regularized.get_str();
}
} // namespace

extern "C" int check_trial(const unsigned char* field, size_t len, int cut,
                           char* out, size_t cap) {
    if (!field || len != free_size*stride || cut<0 || cut>=count || !out) return 1;
    const auto line = evaluate(field, cut);
    if (line.empty() || line.size() >= cap) return 2;
    std::memcpy(out, line.c_str(), line.size()+1);
    return 0;
}
