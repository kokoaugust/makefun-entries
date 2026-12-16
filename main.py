import os
import sys
from math import gcd, isqrt

# Trial-division bound. Every prime <= B is stripped in batch through one
# gcd against the primorial (the product of all those primes), computed in C.
# B = 50000 keeps the build cheap (it runs once per case) while B*B still
# exceeds every Miller-Rabin base below, and sqrt(2^62) < B*B keeps the
# square shortcut in factor_residual a one-step prime verdict.
B = 50000
B2 = B * B


def _build():
    # Odd-only sieve: sieve[i >> 1] tells whether odd i is prime.
    half = (B + 1) // 2
    sieve = bytearray(b"\x01") * half
    sieve[0] = 0
    i = 3
    while i * i <= B:
        if sieve[i >> 1]:
            start = (i * i) >> 1
            sieve[start:half:i] = b"\x00" * ((half - 1 - start) // i + 1)
        i += 2
    sv = sieve
    primes = [2] + [i for i in range(3, B + 1, 2) if sv[i >> 1]]
    # Group the primes into chunks whose product fits in 1024 bits: about
    # 70 chunks, so locating the small factors of one number costs at most
    # one gcd per chunk instead of one modulo per prime.
    chunks = []
    prod = 1
    cur = []
    limit = 1 << 1024
    append = chunks.append
    for p in primes:
        if prod > limit // p:
            append((prod, cur))
            prod = 1
            cur = []
        prod *= p
        cur.append(p)
    if cur:
        append((prod, cur))
    primorial = 1
    for prod, _ in chunks:
        primorial *= prod
    return chunks, primorial


CHUNKS, PRIMORIAL = _build()

# Deterministic Miller-Rabin bases for every n < 2^64 (Sinclair's set).
_BASES = (2, 325, 9375, 28178, 450775, 9780504, 1795265022)


def is_prime(n):
    # Precondition: n > B2 and n has no prime factor <= B, so every base
    # is smaller than n and nonzero modulo n.
    d = n - 1
    s = (d & -d).bit_length() - 1
    d >>= s
    nm1 = n - 1
    for a in _BASES:
        x = pow(a, d, n)
        if x == 1 or x == nm1:
            continue
        for _ in range(s - 1):
            x = (x * x) % n
            if x == nm1:
                break
        else:
            return False
    return True


def rho(n):
    # Pollard's rho with Brent's cycle search and a gcd every 256 steps.
    # Deterministic: start 2, polynomial x^2 + c with c = 1, 2, 3, ...
    if n % 2 == 0:
        return 2
    c = 1
    while True:
        y = 2
        m = 256
        g = 1
        r = 1
        q = 1
        x = y
        ys = y
        while g == 1:
            x = y
            for _ in range(r):
                y = (y * y + c) % n
            k = 0
            while k < r and g == 1:
                ys = y
                lim = r - k
                if lim > m:
                    lim = m
                for _ in range(lim):
                    y = (y * y + c) % n
                    q = (q * (x - y)) % n
                g = gcd(q, n)
                k += m
            r <<= 1
        if g == n:
            g = 1
            while g == 1:
                ys = (ys * ys + c) % n
                g = gcd(x - ys, n)
            if g == n:
                c += 1
                continue
        return g


def _cube_root(n):
    r = int(round(n ** (1.0 / 3.0)))
    while (r + 1) * (r + 1) * (r + 1) <= n:
        r += 1
    while r * r * r > n:
        r -= 1
    return r


def factor_residual(n, out):
    # n > 1 with no prime factor <= B. Appends its prime factors to out.
    while n > 1:
        if n <= B2:
            # A composite here would have a prime factor <= sqrt(n) <= B.
            out.append(n)
            return
        r = isqrt(n)
        if r * r == n:
            # Exact square (isqrt, never a float): factor the root twice.
            # The root is <= 2^31 <= B2 here, so each call ends at once.
            factor_residual(r, out)
            factor_residual(r, out)
            return
        cr = _cube_root(n)
        if cr * cr * cr == n:
            # Exact cube, verified in integers after the float estimate.
            factor_residual(cr, out)
            factor_residual(cr, out)
            factor_residual(cr, out)
            return
        if is_prime(n):
            out.append(n)
            return
        d = rho(n)
        factor_residual(d, out)
        n //= d


def factorize(x):
    if x < 2:
        return []
    _gcd = gcd
    g = _gcd(x, PRIMORIAL)
    factors = []
    n = x
    if g > 1:
        for prod, primes in CHUNKS:
            if g == 1:
                break
            if _gcd(g, prod) == 1:
                continue
            for p in primes:
                if g % p == 0:
                    g //= p
                    while n % p == 0:
                        n //= p
                        factors.append(p)
                    if g == 1:
                        break
    if n > 1:
        rest = []
        factor_residual(n, rest)
        rest.sort()
        factors.extend(rest)
    return factors


def main():
    indir = os.environ.get("MAKEFUN_INPUT_DIR") or "/input"
    outdir = os.environ.get("MAKEFUN_OUTPUT_DIR") or "/output"
    data = None
    outname = None
    if os.path.isdir(indir):
        names = [f for f in os.listdir(indir) if f.endswith(".in")]
        if not names:
            names = os.listdir(indir)
        if names:
            names.sort()
            inname = names[0]
            with open(os.path.join(indir, inname), "rb") as fh:
                data = fh.read()
            outname = inname[:-3] + ".out" if inname.endswith(".in") else inname + ".out"
    if data is None:
        data = sys.stdin.buffer.read()
    nums = list(map(int, data.split()))
    if not nums:
        return
    xs = nums[1:1 + nums[0]]
    cache = {}
    lines = []
    for x in xs:
        line = cache.get(x)
        if line is None:
            line = " ".join(map(str, factorize(x)))
            cache[x] = line
        lines.append(line)
    text = "\n".join(lines) + "\n"
    if outname is None:
        sys.stdout.write(text)
    else:
        os.makedirs(outdir, exist_ok=True)
        with open(os.path.join(outdir, outname), "w") as fh:
            fh.write(text)


if __name__ == "__main__":
    main()
