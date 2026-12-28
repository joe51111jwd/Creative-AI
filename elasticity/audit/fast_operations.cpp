// This test translation unit only exposes scalar boxes to a rational oracle.
#include "../editbounds/fast.cpp"
extern "C" int audit_interval(int op, const std::int64_t* in, std::int64_t* out) noexcept {
    try {
        const Box a{in[0],in[1]}, b{in[2],in[3]};
        Box c;
        switch (op) {
            case 0: c=a+b; break;
            case 1: c=a-b; break;
            case 2: c=a*b; break;
            case 3: c=a/b; break;
            case 4: c=a.mid(); break;
            case 5: c=a.meet(b); break;
            case 6: c=Box::ratio(in[0],in[2]); break;
            case 7: c=times(a,3); break;
            default: return 5;
        }
        out[0]=c.lo;
        out[1]=c.hi;
        return 0;
    } catch (int code) {
        return code;
    } catch (...) {
        return 5;
    }
}
