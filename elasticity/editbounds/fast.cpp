// Outward, checked fixed-point intervals for the cap benchmark.
// C++20. No floating-point arithmetic, iteration tolerance, or BLAS here.
#include <algorithm>
#include <array>
#include <cstdint>
#include <limits>

namespace {
using I = std::int64_t;
using W = __int128;
using std::array;
constexpr int P = 48, K = 12, MaxN = 27;
constexpr I scale = I{1} << P;
constexpr I minI = std::numeric_limits<I>::min(), maxI = std::numeric_limits<I>::max();

inline I narrow(W x) {
    if (x < minI || x > maxI) throw 1;
    return I(x);
}

// In each pair the real value lies in [lo,hi] / 2^P.
struct Box {
    I lo{}, hi{};
    Box() = default;
    Box(I a, I b) : lo(a), hi(b) {}
    Box operator+(Box b) const { return {narrow(W(lo)+b.lo),narrow(W(hi)+b.hi)}; }
    Box operator-(Box b) const { return {narrow(W(lo)-b.hi),narrow(W(hi)-b.lo)}; }
    Box operator*(Box b) const {
        const W a1 = W(lo)*b.lo, a2 = W(lo)*b.hi, a3 = W(hi)*b.lo, a4 = W(hi)*b.hi;
        const W mn = std::min(std::min(a1,a2),std::min(a3,a4));
        const W mx = std::max(std::max(a1,a2),std::max(a3,a4));
        // C++20 guarantees that signed right shift rounds toward negative infinity.
        return {narrow(mn >> P),narrow(-((-mx) >> P))};
    }
    static Box ratio(I num, I den) {
        if (den <= 0) throw 2;
        const W z = W(num)*scale, q = z/den, r = z%den;
        return {narrow(q-(r<0)),narrow(q+(r>0))};
    }
    Box operator/(Box positive) const {
        if (positive.lo <= 0) throw 2;
        return {ratio(lo,lo<0 ? positive.lo : positive.hi).lo,
                ratio(hi,hi<0 ? positive.hi : positive.lo).hi};
    }
    Box mid() const {
        I m = I((W(lo)+hi)/2);
        return {m,m};
    }
    Box meet(Box b) const {
        Box z{std::max(lo,b.lo),std::min(hi,b.hi)};
        if (z.hi < z.lo) throw 3;
        return z;
    }
};
inline Box times(Box a, I x) {
    // Only called with small positive constants.
    return {narrow(W(x)*a.lo),narrow(W(x)*a.hi)};
}

using Vector = array<Box,MaxN>;
using Matrix = array<Vector,MaxN>;
using Point = array<I,3>;

Point minus(Point x, Point y) { return {x[0]-y[0],x[1]-y[1],x[2]-y[2]}; }
I dot(Point x, Point y) { return x[0]*y[0] + x[1]*y[1] + x[2]*y[2]; }
Point cross(Point x, Point y) {
    return {x[1]*y[2]-x[2]*y[1], x[2]*y[0]-x[0]*y[2], x[0]*y[1]-x[1]*y[0]};
}

struct Element {
    array<int,4> id{};
    I det{}, m{};
    Point g[4]{};

    // Coordinates and mu=lambda in multiples of 1/256. Parameter checks
    // below imply |coordinate difference| <= 512, |g| <= 6*512^2.
    void assemble(Matrix& A, const array<Point,9>& p, array<int,4> nodes, I mu) {
        id = nodes;
        m = mu;
        Point a = minus(p[id[1]],p[id[0]]);
        Point b = minus(p[id[2]],p[id[0]]);
        Point c = minus(p[id[3]],p[id[0]]);
        g[1] = cross(b,c); g[2] = cross(c,a); g[3] = cross(a,b);
        det = dot(a,g[1]);
        if (!det) throw 4;
        for (int i=0;i<3;++i) g[0][i] = -g[1][i]-g[2][i]-g[3][i];
        if (det < 0) {
            det = -det;
            for (auto& row:g) for (auto& v:row) v = -v;
        }
        const I den = 6*256*256*det;
        for (int i=0;i<4;++i) for (int j=0;j<4;++j) {
            I t = dot(g[i],g[j]);
            for (int x=0;x<3;++x) for (int y=0;y<3;++y) {
                int r = 3*id[i]+x, s = 3*id[j]+y;
                if (r < s) continue;
                I num = m*(g[i][x]*g[j][y] + g[i][y]*g[j][x] + (x==y ? t : 0));
                A[r][s] = A[r][s]+Box::ratio(num,den);
            }
        }
    }

    Box moment(const Vector& x) const {
        // B = mu times the displacement gradient. Translation is removed
        // before evaluation, since the four shape function gradients sum to 0.
        Box B[3][3]{};
        for (int i=1;i<4;++i) for (int k=0;k<3;++k) {
            Box v = Box::ratio(m*g[i][k],det);
            for (int a=0;a<3;++a) {
                Box jump = x[3*id[i]+a]-x[3*id[0]+a];
                B[a][k] = B[a][k]+v*jump;
            }
        }
        Box q;
        for (int i=0;i<3;++i) {
            int j = (i+1)%3;
            Box d = B[i][i]-B[j][j], sh = B[i][j]+B[j][i];
            q = q + times(d*d,2) + times(sh*sh,3);
        }
        return q*q;
    }
};

// The lower triangle stores the symmetric Schur front. Once each column is
// eliminated the corresponding upper row stores its multipliers.
void factor(Matrix& A, int n) {
    for (int k=0;k<n;++k) {
        if (A[k][k].lo <= 0) throw 2;
        for (int j=k+1;j<n;++j) {
            Box w = A[j][k]/A[k][k];
            A[k][j] = w;
            for (int i=j;i<n;++i) A[i][j] = A[i][j]-w*A[i][k];
        }
    }
}

Vector solve(const Matrix& A, Vector b, int n) {
    for (int k=0;k<n;++k)
        for (int j=k+1;j<n;++j) b[j] = b[j]-A[k][j]*b[k];
    for (int i=n-1;i>=0;--i) {
        for (int j=i+1;j<n;++j) b[i] = b[i]-A[j][i]*b[j];
        b[i] = b[i]/A[i][i];
    }
    return b;
}

// Each polynomial term is stored once ordered i<=j<=k<=l.
// 1820 = binomial(16,4) for 13 augmented trace entries.
Box quartic(const Box* coeff, const array<Box,13>& z) {
    Box a;
    for (int i=0;i<13;++i) {
        Box b;
        for (int j=i;j<13;++j) {
            Box c;
            for (int k=j;k<13;++k) {
                Box d;
                for (int l=k;l<13;++l) d = d+(*coeff++)*z[l];
                c = c+d*z[k];
            }
            b = b+c*z[j];
        }
        a = a+b*z[i];
    }
    return a;
}

void evaluate(const I* raw, const int* params, I* output) {
    // Read low/high integer pairs from the validated Python cache.
    array<Box,2015> in{};
    for (auto& x:in) {
        I lo = *raw++, hi = *raw++;
        if (lo > hi) throw 3;
        x = {lo,hi};
    }
    const Box* ptr = in.data();
    Matrix A{};
    Vector f{};
    for (int i=0;i<K;++i) for (int j=0;j<K;++j) A[i][j] = *ptr++;
    for (int i=0;i<K;++i) f[i] = *ptr++;
    Box c0 = *ptr++;
    const Box* rows = ptr;
    ptr += 2*13;
    const Box* anchor = ptr;
    ptr += 12;
    // 144+12+1+26+12+1820=2015.
    f[12]=Box::ratio(-1,2); f[13]=Box::ratio(1,10); f[14]=Box::ratio(-1,1);
    int height = params[0];
    if (height<1 || height>256) throw 4;
    array<Point,9> p{{{0,0,0},{0,256,0},{0,256,256},{0,0,256},{height,128,128}}};
    array<Element,6> e{};
    e[0].assemble(A,p,{0,1,2,4},256);
    e[1].assemble(A,p,{0,2,3,4},256);
    int ne = 2, nodes = 5;
    for (int i=0;i<4;++i) {
        I d=params[3*i+1], w=params[3*i+2], m=params[3*i+3];
        if (!d && !w && !m) continue;
        if (d<1 || d>256 || w<1 || w>256 || m<1 || m>1024) throw 4;
        const Point fins[4] = {{d,128,-w},{d,256+w,128},{d,128,256+w},{d,-w,128}};
        p[nodes] = fins[i];
        e[ne++].assemble(A,p,{i,(i+1)%4,4,nodes},m);
        ++nodes;
    }
    int n = 3*nodes;
    Matrix lu = A;
    factor(lu,n);
    Vector x = solve(lu,f,n);
    // Interval refinement. mid is just an arbitrary, exactly represented trial.
    Vector mid{}, residual = f;
    for (int i=0;i<n;++i) mid[i] = x[i].mid();
    for (int i=0;i<n;++i) {
        for (int j=0;j<n;++j) {
            const Box& a = A[std::max(i,j)][std::min(i,j)];
            residual[i] = residual[i] - a*mid[j];
        }
    }
    Vector dx = solve(lu,residual,n);
    for (int i=0;i<n;++i) x[i] = x[i].meet(mid[i]+dx[i]);
    Box compliance = c0;
    for (int i=0;i<n;++i) compliance = compliance + f[i]*x[i];
    array<Box,4> answer{};
    answer[0] = compliance;
    for (int i=1;i<=2;++i) {
        Box val = *rows++;
        for (int j=0;j<K;++j) val = val+(*rows++)*x[j];
        answer[i] = val;
    }
    array<Box,13> z{};
    z[0] = {scale,scale};
    for (int i=0;i<K;++i) z[i+1] = x[i]-anchor[i];
    Box moment = quartic(ptr,z);
    for (int i=0;i<ne;++i) moment = moment+e[i].moment(x);
    answer[3] = moment; // epsilon^4 and the fourth root are applied by Python.
    for (auto val:answer) {
        if (val.lo>val.hi) throw 3;
        *output++=val.lo;
        *output++=val.hi;
    }
}
}

extern "C" int cap_bounds(const std::int64_t* data, int size, const int* params,
                          int count, std::int64_t* result, int out_size) noexcept {
    if (!data || !params || !result || size!=4030 || count!=13 || out_size!=8) return 4;
    try { evaluate(data,params,result); return 0; }
    catch (int reason) { return reason; }
    catch (...) { return 5; }
}

