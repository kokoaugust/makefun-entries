import os
import sys
from math import gcd, isqrt


def _small_primes(limit=1000):
    sieve = bytearray(b"\x01") * (limit + 1)
    sieve[0:2] = b"\x00\x00"
    for i in range(2, int(limit ** 0.5) + 1):
        if sieve[i]:
            step = i
            start = i * i
            sieve[start:limit + 1:step] = b"\x00" * ((limit - start) // step + 1)
    return [i for i in range(2, limit + 1) if sieve[i]]


SMALL_PRIMES = _small_primes()

# Deterministic Miller-Rabin bases for n < 2**64.
_MR_BASES = (2, 325, 9375, 28178, 450775, 9780504, 1795265022)


_SMALL_SET = frozenset((2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37))
_PRIMORIAL_37 = 7420738134810


def is_prime(n):
    if n < 38:
        return n in _SMALL_SET
    if gcd(n, _PRIMORIAL_37) != 1:
        return False
    d = n - 1
    s = (d & -d).bit_length() - 1
    d >>= s
    for a in _MR_BASES:
        a %= n
        if a == 0:
            continue
        x = pow(a, d, n)
        if x == 1 or x == n - 1:
            continue
        for _ in range(s - 1):
            x = (x * x) % n
            if x == n - 1:
                break
        else:
            return False
    return True


def pollard_brent(n):
    # Pollard rho with Brent's teleporting tortoise and batched gcd.
    # Deterministic: tries x^2 + c from y = 2 for c = 1, 2, 3, ...
    # until a proper factor appears (some n defeat c = 1).
    if n & 1 == 0:
        return 2
    if n % 3 == 0:
        return 3
    for c in range(1, 1000):
        x = 2
        y = 2
        power = 1
        lam = 0
        q = 1
        g = 1
        steps = 0
        ys = y
        while g == 1:
            ys = y
            lim = power - lam
            if lim > 128:
                lim = 128
            for _ in range(lim):
                y = (y * y + c) % n
                q = q * (x - y) % n
            lam += lim
            steps += lim
            g = gcd(q, n)
            if g == 1:
                if lam == power:
                    x = y
                    power <<= 1
                    lam = 0
                    q = 1
                if steps > (1 << 22):
                    break
        if g == n:
            g = 1
            y = ys
            while g == 1:
                y = (y * y + c) % n
                g = gcd(x - y if x >= y else y - x, n)
        if 1 < g < n:
            return g
    return n


def sigma(n):
    if n == 1:
        return 1
    if is_prime(n):
        return n + 1
    result = 1
    m = n
    factors = {}
    for p in SMALL_PRIMES:
        if p * p > m:
            break
        if m % p == 0:
            e = 0
            while m % p == 0:
                m //= p
                e += 1
            factors[p] = e
        if m == 1:
            break
    stack = []
    if m > 1:
        stack.append(m)
    while stack:
        x = stack.pop()
        if x == 1:
            continue
        if x & 1 == 0:
            e = (x & -x).bit_length() - 1
            factors[2] = factors.get(2, 0) + e
            x >>= e
            if x == 1:
                continue
        if is_prime(x):
            factors[x] = factors.get(x, 0) + 1
            continue
        r = isqrt(x)
        if r * r == x:
            stack.append(r)
            stack.append(r)
            continue
        d = 0
        a = r + 1
        for _ in range(256):
            b2 = a * a - x
            b = isqrt(b2)
            if b * b == b2:
                d = a - b
                break
            a += 1
        if d <= 1 or d >= x:
            d = pollard_brent(x)
        stack.append(d)
        stack.append(x // d)
    for p, e in factors.items():
        result *= (pow(p, e + 1) - 1) // (p - 1)
    return result


def solve(data):
    nums = list(map(int, data.split()))
    if not nums:
        return ""
    n = nums[0]
    xs = nums[1:1 + n]
    cache = {}
    out = []
    for x in xs:
        v = cache.get(x)
        if v is None:
            v = sigma(x)
            cache[x] = v
        out.append(str(v))
    return "\n".join(out) + "\n"


def main():
    in_dir = os.environ.get("MAKEFUN_INPUT_DIR", "/input")
    out_dir = os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")
    try:
        names = sorted(f for f in os.listdir(in_dir) if f.endswith(".in"))
    except OSError:
        names = []
    if names:
        name = names[0]
        with open(os.path.join(in_dir, name), "rb") as f:
            data = f.read()
        out = solve(data)
        os.makedirs(out_dir, exist_ok=True)
        out_name = name[:-3] + ".out" if name.endswith(".in") else name + ".out"
        with open(os.path.join(out_dir, out_name), "w") as f:
            f.write(out)
    else:
        data = sys.stdin.buffer.read()
        sys.stdout.write(solve(data))


if __name__ == "__main__":
    main()
