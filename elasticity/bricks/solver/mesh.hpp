#pragma once
// Shared grid and element indexing. Local corner u has bits (x,y,z) = (4,2,1).
#include <algorithm>
#include <array>
#include <bit>
#include <cmath>
#include <cstdint>
#include <limits>
#include <stdexcept>
#include <vector>

namespace brick {
using std::array, std::vector;
using I = std::int64_t;
using W = __int128;
using U = std::uint64_t;
using Point = array<int, 3>;
using Corners = array<int, 8>;

constexpr int bit(int u, int a) { return (u >> (2-a)) & 1; }

// 72 * integral d_a N_u * d_b N_v.
constexpr int grad(int u, int v, int a, int b) {
    int g = (a == b ? 2 : 3) * (2*bit(u,a)-1) * (2*bit(v,b)-1);
    for (int k=0; k<3; ++k)
        if (k != a && k != b && bit(u,k) == bit(v,k)) g *= 2;
    return g;
}

constexpr auto stiffness() {
    array<array<I,24>,24> A{};
    for (int i=0; i<24; ++i) for (int j=0; j<24; ++j) {
        int u=i/3, v=j/3, a=i%3, b=j%3;
        A[i][j] = 3*grad(u,v,a,b) + 2*grad(u,v,b,a);
        if (a == b) for (int k=0; k<3; ++k) A[i][j] += 2*grad(u,v,k,k);
    }
    return A;
}

alignas(64) inline constexpr auto A = stiffness();  // K_e = (5/1872) A
static_assert(std::numeric_limits<double>::is_iec559 && sizeof(double) == 8);
static_assert(sizeof(int) == 4);
static_assert([]() constexpr {
    for (auto& row : A) {
        I sum=0;
        for (auto x : row) sum += (x<0 ? -x : x);
        if (sum != 472) return false;
    }
    return true;
}());

// Nonzero binary64 input, kept as sign * mantissa * 2^exp.
struct Load {
    int dof;
    bool negative;
    U mantissa;
    int exp;

    Load(int index, U bits) : dof(index), negative(bits>>63) {
        int be = int((bits>>52)&2047);
        if (be == 2047) throw std::invalid_argument("force must be finite");
        mantissa = (bits & ((U(1)<<52)-1)) | (U(be!=0)<<52);
        exp = std::max(be,1) - 1075;
    }

    int ilog() const { return exp + int(std::bit_width(mantissa)) - 1; }

    // Exact floor and ceiling of the scaled load. Caller ensures |f| 2^s < 2^52.
    void bracket(int s, I& lo, I& hi) const {
        int t = exp+s;
        I m;
        bool rem;
        if (t >= 0) {
            if (t > 51 || (mantissa >> (52-t)))
                throw std::overflow_error("force scale");
            m = I(mantissa << t);
            rem = false;
        } else if (t <= -53) {
            m = 0;
            rem = true;
        } else {
            m = I(mantissa >> -t);
            rem = (U(m) << -t) != mantissa;
        }
        lo = negative ? -m-rem : m;
        hi = negative ? -m : m+rem;
    }
};

struct Edge {
    int parent;         // -1 for a clamped face
    Point center2;      // twice the center of this face
};

constexpr int max_active = 1 << 20;  // integer range proof in SOLVER.md
constexpr int max_grid = 1 << 24;

struct Mesh {
    Point shape;
    int n = 0;                          // number of free nodes
    vector<Corners> cells;              // compact indices, n denotes all held nodes
    vector<Point> origins, nodes;
    vector<int> free, owner, bfs;
    vector<Edge> edges;
    vector<Load> loads;
    vector<double> rhs;
    int force_scale = 2048;

    Mesh(int nx, int ny, int nz, const unsigned char* cubes,
         const unsigned char* held, const double* force) : shape{nx,ny,nz} {
        for (int d : shape) if (d<1 || d>max_active)
            throw std::invalid_argument("unsupported grid dimension");
        if (I(nx+1)*(ny+1)*(nz+1) > max_grid)
            throw std::invalid_argument("grid too large");
        int sy=nz+1, sx=(ny+1)*sy, count=(nx+1)*sx;
        vector<int> cube_id(nx*ny*nz,-1), node_id(count,-1);
        Corners off{};
        for (int u=0; u<8; ++u) off[u]=bit(u,0)*sx+bit(u,1)*sy+bit(u,2);

        int g=0;
        for (int x=0; x<nx; ++x) for (int y=0; y<ny; ++y)
            for (int z=0; z<nz; ++z,++g) if (cubes[g]) {
                if (cells.size() >= max_active)
                    throw std::invalid_argument("too many active cubes");
                cube_id[g] = int(cells.size());
                int base = x*sx + y*sy + z;
                auto& cell = cells.emplace_back();
                origins.push_back({x,y,z});
                for (int u=0; u<8; ++u) {
                    cell[u] = base + off[u];
                    node_id[cell[u]] = -2;
                }
            }
        if (cells.empty()) throw std::invalid_argument("empty grid");

        for (int i=0; i<count; ++i) {
            U bits[3];
            for (int a=0; a<3; ++a) bits[a]=std::bit_cast<U>(force[3*i+a]);
            bool loaded = ((bits[0] | bits[1] | bits[2]) << 1) != 0;
            if (node_id[i] == -1 || held[i]) {
                if (loaded) throw std::invalid_argument("force outside active free nodes");
                node_id[i] = -1;
                continue;
            }
            if (n >= max_active) throw std::invalid_argument("too many free nodes");
            node_id[i] = n;
            free.push_back(i);
            nodes.push_back({i/sx, (i/sy)%(ny+1), i%sy});
            if (loaded) for (int a=0; a<3; ++a) if (bits[a]<<1) {
                auto& f = loads.emplace_back(3*n+a,bits[a]);
                force_scale = std::min(force_scale,51-f.ilog());
            }
            ++n;
        }
        rhs.resize(3*n);
        for (const auto& f : loads)
            rhs[f.dof] = force[3*free[f.dof/3]+f.dof%3];
        for (auto& cell : cells) for (int& i : cell)
            i = node_id[i] < 0 ? n : node_id[i];
        form_forest(cube_id);
    }

    void form_forest(const vector<int>& cube_id) {
        // Directions -x,+x,-y,+y,-z,+z. All four held corners anchor a root.
        constexpr int faces[6] = {0x0f,0xf0,0x33,0xcc,0x55,0xaa};
        int m=int(cells.size()), ny=shape[1], nz=shape[2];
        edges.resize(m,Edge{-2,{}});
        owner.assign(n,-1);
        bfs.reserve(m);
        auto attach = [&](int e, int parent, int face) {
            Point center{};
            for (int a=0; a<3; ++a)
                center[a]=2*origins[e][a]+(face/2 == a ? 2*(face%2) : 1);
            edges[e]={parent,center};
            bfs.push_back(e);
        };
        for (int e=0; e<m; ++e) {
            int mask=0;
            for (int u=0; u<8; ++u) mask |= int(cells[e][u]==n)<<u;
            if (!mask) continue;
            for (int d=0; d<6; ++d) if ((mask&faces[d]) == faces[d]) {
                attach(e,-1,d);
                break;
            }
        }
        for (size_t step=0; step<bfs.size(); ++step) {
            int e=bfs[step];
            for (int i : cells[e]) if (i<n && owner[i]<0) owner[i]=e;
            Point p=origins[e];
            for (int d=0; d<6; ++d) {
                Point q=p;
                int a=d/2;
                q[a] += 2*(d%2)-1;
                if (q[a]<0 || q[a]>=shape[a]) continue;
                int j=cube_id[(q[0]*ny+q[1])*nz+q[2]];
                if (j>=0 && edges[j].parent == -2) attach(j,e,d^1);
            }
        }
        if (int(bfs.size()) != m)
            throw std::invalid_argument("a face component has no fully clamped face");
    }
};
} // namespace brick
