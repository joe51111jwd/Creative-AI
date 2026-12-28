// Optional unit-tetrahedron exterior contraction for a fixed point cap query.
// This translation unit exports the same online cap_bounds as fast.cpp.
#include "fast.cpp"
#include <vector>

namespace {
struct Positions {
    int first[91]{}, second[91]{}, quarticIndex[91][91]{};
    Positions() {
        int s=0, t=0;
        int id[13][13][13][13]{};
        for (int i=0;i<13;++i) for (int j=i;j<13;++j) {
            first[s]=i;
            second[s++]=j;
            for (int k=j;k<13;++k) for (int l=k;l<13;++l) id[i][j][k][l]=t++;
        }
        if (s!=91 || t!=1820) throw 3;
        for (int i=0;i<91;++i) for (int j=i;j<91;++j) {
            int a=first[i], b=second[i], c=first[j], d=second[j];
            // a<=b, c<=d, a<=c.
            if (b>c) std::swap(b,c);
            if (c>d) std::swap(c,d);
            quarticIndex[i][j] = id[a][b][c][d];
        }
    }
};

void contract(const I* raw, int rows, const int* edges, int cells, const I* center, I* out) {
    Positions pos;
    std::vector<array<Box,13>> field(rows);
    for (auto& x:field) {
        for (auto& a:x) {
            a = {raw[0],raw[1]};
            if (a.lo > a.hi) throw 3;
            raw += 2;
        }
        for (int j=1;j<13;++j) x[0] = x[0] + x[j]*Box{center[j-1],center[j-1]};
    }
    array<Box,1820> total{};
    for (int e=0;e<cells;++e) {
        // Each tetrahedron has one unit axial edge per derivative. Ordering is
        // differentiation index, then displacement component, then response.
        Box g[3][3][13];
        for (int k=0;k<3;++k) for (int a=0;a<3;++a) {
            int i=*edges++, j=*edges++;
            if (std::min(i,j)<0 || std::max(i,j)>=rows) throw 4;
            for (int l=0;l<13;++l) g[k][a][l] = field[j][l]-field[i][l];
        }
        Box m[13][6];
        for (int l=0;l<13;++l) for (int a=0;a<3;++a) {
            int b=(a+1)%3;
            m[l][a] = g[a][a][l]-g[b][b][l];
            m[l][a+3] = g[a][b][l]+g[b][a][l];
        }
        Box q[91];
        for (int i=0;i<91;++i) {
            auto& a=m[pos.first[i]];
            auto& b=m[pos.second[i]];
            Box normal=a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
            Box shear=a[3]*b[3]+a[4]*b[4]+a[5]*b[5];
            Box value=times(normal,2)+times(shear,3);
            q[i] = pos.first[i]==pos.second[i] ? value : times(value,2);
        }
        for (int i=0;i<91;++i) for (int j=i;j<91;++j) {
            Box item=q[i]*q[j];
            int id=pos.quarticIndex[i][j];
            total[id] = total[id]+(i==j ? item : times(item,2));
        }
    }
    for (auto& x:total) {
        *out++=x.lo;
        *out++=x.hi;
    }
}
}

extern "C" int cap_contract(const std::int64_t* field, int rows, const int* edges, int cells,
                            const std::int64_t* center, std::int64_t* output) noexcept {
    if (!field || !edges || !center || !output || rows<=0 || cells<=0) return 4;
    try { contract(field,rows,edges,cells,center,output); return 0; }
    catch (int reason) { return reason; }
    catch (...) { return 5; }
}

