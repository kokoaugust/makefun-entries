import os
import sys
import math
import random
from pathlib import Path

# Deterministic Miller-Rabin bases for < 2^64
_MR_BASES = (2, 325, 9375, 28178, 450775, 9780504, 1795265022)


def _sieve(limit: int):
    bs = bytearray(b"\x01") * (limit + 1)
    bs[0:2] = b"\x00\x00"
    for i in range(2, int(limit ** 0.5) + 1):
        if bs[i]:
            step = i
            start = i * i
            bs[start:limit + 1:step] = b"\x00" * ((limit - start) // step + 1)
    return tuple(i for i in range(2, limit + 1) if bs[i])


# Trial division primes up to 1000 (optimisation: strips small factors
# before Miller-Rabin / Pollard, very cheap for N <= 128)
_SMALL_PRIMES = _sieve(1000)
_MR_SMALL = _SMALL_PRIMES[:25]

_rng = random.Random(0xC0FFEE123456789)


def is_prime(n: int) -> bool:
    if n < 2:
        return False
    for p in _MR_SMALL:
        if n % p == 0:
            return n == p
    d = n - 1
    s = (d & -d).bit_length() - 1
    d >>= s
    for a in _MR_BASES:
        if a % n == 0:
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


def _pm1_chunks(bound: int = 30000, per: int = 32):
    chunks = []
    cur = 1
    lst = []
    for p in _sieve(bound):
        pe = p
        while pe * p <= bound:
            pe *= p
        cur *= pe
        lst.append(pe)
        if len(lst) == per:
            chunks.append((cur, tuple(lst)))
            cur = 1
            lst = []
    if lst:
        chunks.append((cur, tuple(lst)))
    return tuple(chunks)


# Pollard p-1 stage 1 (B = 30000), chunked so a gcd is taken every 32
# prime powers. pow() runs in C, so this cheaply splits every factor
# whose p-1 is 30000-smooth before the Python-level rho loop starts.
_PM1_CHUNKS = _pm1_chunks()


def _pollard_pminus1(n: int):
    gcd = math.gcd
    a = 2
    for exp, lst in _PM1_CHUNKS:
        prev = a
        a = pow(a, exp, n)
        g = gcd(a - 1, n)
        if g == 1:
            continue
        if g < n:
            return g
        a = prev
        for pe in lst:
            a = pow(a, pe, n)
            g = gcd(a - 1, n)
            if 1 < g < n:
                return g
            if g == n:
                return None
        return None
    return None


def pollard_rho(n: int) -> int:
    if n % 2 == 0:
        return 2
    if n % 3 == 0:
        return 3
    g = _pollard_pminus1(n)
    if g is not None:
        return g
    gcd = math.gcd
    randrange = _rng.randrange
    # Brent cycle detection with gcd batching (batch 256). Differences
    # are accumulated into a 16-step block product and reduced mod n
    # once per block instead of once per step, and the inner loops are
    # unrolled; the sign of a difference is irrelevant mod n for gcd.
    while True:
        y = randrange(1, n)
        c = randrange(1, n)
        m = 256
        g = 1
        r = 1
        q = 1
        x = y
        ys = y
        restart = False
        while g == 1:
            if r > 524288:
                restart = True
                break
            x = y
            rem = r
            while rem >= 4:
                y = (y * y + c) % n
                y = (y * y + c) % n
                y = (y * y + c) % n
                y = (y * y + c) % n
                rem -= 4
            for _ in range(rem):
                y = (y * y + c) % n
            k = 0
            while k < r and g == 1:
                ys = y
                lim = m if m < r - k else r - k
                rem = lim
                while rem >= 16:
                    p = 1
                    y = (y * y + c) % n; p *= x - y
                    y = (y * y + c) % n; p *= x - y
                    y = (y * y + c) % n; p *= x - y
                    y = (y * y + c) % n; p *= x - y
                    y = (y * y + c) % n; p *= x - y
                    y = (y * y + c) % n; p *= x - y
                    y = (y * y + c) % n; p *= x - y
                    y = (y * y + c) % n; p *= x - y
                    y = (y * y + c) % n; p *= x - y
                    y = (y * y + c) % n; p *= x - y
                    y = (y * y + c) % n; p *= x - y
                    y = (y * y + c) % n; p *= x - y
                    y = (y * y + c) % n; p *= x - y
                    y = (y * y + c) % n; p *= x - y
                    y = (y * y + c) % n; p *= x - y
                    y = (y * y + c) % n; p *= x - y
                    q = q * (p % n) % n
                    rem -= 16
                for _ in range(rem):
                    y = (y * y + c) % n
                    q = q * (x - y) % n
                g = gcd(q, n)
                k += m
            r <<= 1
        if restart:
            continue
        if g == n:
            g = 1
            while g == 1:
                ys = (ys * ys + c) % n
                g = gcd(x - ys, n)
            if g == n:
                continue
        return g


def _factor_into(n: int, out: dict) -> None:
    if n == 1:
        return
    if is_prime(n):
        out[n] = out.get(n, 0) + 1
        return
    d = pollard_rho(n)
    _factor_into(d, out)
    _factor_into(n // d, out)


def _sigma_from_factors(factors: dict) -> int:
    result = 1
    for p, e in factors.items():
        # (p^(e+1)-1)/(p-1) computed as geometric sum to stay exact
        s = 1
        pw = 1
        for _ in range(e):
            pw *= p
            s += pw
        result *= s
    return result


def _prepare(n: int):
    """Trial-divide by primes <= 1000. Returns (remainder, factors)."""
    factors = {}
    x = n
    for p in _SMALL_PRIMES:
        if p * p > x:
            break
        if x % p == 0:
            e = 0
            while x % p == 0:
                x //= p
                e += 1
            factors[p] = e
            if x == 1:
                break
    return x, factors


def _factor_worker(x: int) -> dict:
    # Reseed per worker/number so forked workers do not walk identical
    # Pollard sequences.
    _rng.seed((x ^ 0x9E3779B97F4A7C15) + (os.getpid() << 32))
    factors = {}
    _factor_into(x, factors)
    return factors


def sigma_of(n: int, cache: dict) -> int:
    if n in cache:
        return cache[n]
    if n == 1:
        cache[n] = 1
        return 1
    x, factors = _prepare(n)
    if x > 1:
        _factor_into(x, factors)
    result = _sigma_from_factors(factors)
    cache[n] = result
    return result


def compute_sigmas(xs):
    """Sigma for each x, with per-value caching. Hard composites
    (remaining after trial division and a primality test) are factored
    in parallel when there are several of them; any pool failure falls
    back to sequential factoring."""
    cache = {}
    pending = {}  # remainder -> list of original values sharing it
    prepared = {}
    for n in xs:
        if n in cache or n in prepared:
            continue
        if n == 1:
            cache[n] = 1
            continue
        x, factors = _prepare(n)
        if x == 1:
            cache[n] = _sigma_from_factors(factors)
        elif is_prime(x):
            factors[x] = factors.get(x, 0) + 1
            cache[n] = _sigma_from_factors(factors)
        else:
            prepared[n] = (x, factors)
            pending.setdefault(x, []).append(n)
    if pending:
        remainders = list(pending.keys())
        factored = {}
        done = False
        if len(remainders) >= 4:
            try:
                import multiprocessing as mp
                from concurrent.futures import ProcessPoolExecutor

                workers = min(os.cpu_count() or 1, len(remainders))
                if workers > 1:
                    ctx = mp.get_context("fork")
                    with ProcessPoolExecutor(max_workers=workers, mp_context=ctx) as ex:
                        for x, fac in zip(remainders, ex.map(_factor_worker, remainders, chunksize=1)):
                            factored[x] = fac
                    done = True
            except Exception:
                factored = {}
                done = False
        if not done:
            for x in remainders:
                factored[x] = _factor_worker(x)
        for n, (x, factors) in prepared.items():
            merged = dict(factors)
            for p, e in factored[x].items():
                merged[p] = merged.get(p, 0) + e
            cache[n] = _sigma_from_factors(merged)
    return [cache[x] for x in xs]


def main() -> None:
    input_dir = Path("/input")
    output_dir = Path("/output")
    in_files = sorted(input_dir.glob("*.in"))
    if not in_files:
        # fallback: any file in /input
        in_files = sorted(p for p in input_dir.iterdir() if p.is_file())
    if not in_files:
        return
    in_path = in_files[0]
    data = in_path.read_text().strip().split()
    if not data:
        return
    nums = list(map(int, data))
    n = nums[0]
    xs = nums[1:1 + n]
    # If file contains fewer/more numbers than N, trust actual count when short
    if len(xs) < n:
        xs = nums[1:]
    out_lines = [str(v) for v in compute_sigmas(xs)]
    output_dir.mkdir(parents=True, exist_ok=True)
    out_path = output_dir / (in_path.stem + ".out")
    out_path.write_text("\n".join(out_lines) + ("\n" if out_lines else ""))


if __name__ == "__main__":
    main()
