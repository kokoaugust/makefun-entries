import os
import sys

sys.setrecursionlimit(10000)


def first_component(adj, mask):
    seed = mask & -mask
    comp = seed
    frontier = seed
    while frontier:
        nb = 0
        f = frontier
        while f:
            b = f & -f
            nb |= adj[b.bit_length() - 1]
            f ^= b
        frontier = nb & mask & ~comp
        comp |= frontier
    return comp


def bipartite_colors(adj, mask):
    c0 = 0
    c1 = 0
    rem = mask
    while rem:
        seed = rem & -rem
        rem ^= seed
        c0 |= seed
        seen = seed
        frontier = seed
        cur0 = True
        while frontier:
            nb = 0
            f = frontier
            while f:
                b = f & -f
                nb |= adj[b.bit_length() - 1]
                f ^= b
            nb &= mask
            if cur0:
                if nb & c0:
                    return None
            else:
                if nb & c1:
                    return None
            new = nb & ~seen
            if cur0:
                c1 |= new
            else:
                c0 |= new
            seen |= new
            rem &= ~new
            frontier = new
            cur0 = not cur0
    return c0, c1


def matching_size(adj, c0, c1):
    if c0.bit_count() > c1.bit_count():
        c0, c1 = c1, c0
    lefts = []
    mm = c0
    while mm:
        b = mm & -mm
        lefts.append(b.bit_length() - 1)
        mm ^= b
    lefts.sort(key=lambda v: (adj[v] & c1).bit_count())
    match_r = {}

    def try_k(u, seen):
        nb = adj[u] & c1
        while nb:
            b = nb & -nb
            w = b.bit_length() - 1
            nb ^= b
            if w in seen:
                continue
            seen.add(w)
            if w not in match_r or try_k(match_r[w], seen):
                match_r[w] = u
                return True
        return False

    result = 0
    for u in lefts:
        if try_k(u, set()):
            result += 1
    return result


def matching_lb(adj, mask, limit=100):
    lb = 0
    m = mask
    while m:
        b = m & -m
        v = b.bit_length() - 1
        m ^= b
        nb = adj[v] & m
        if nb:
            m ^= nb & -nb
            lb += 1
            if lb >= limit:
                return lb
    return lb


def greedy_ub(adj, mask):
    m = mask
    cover = 0
    cnt = 0
    while True:
        maxd = 0
        bv = -1
        mm = m
        while mm:
            b = mm & -mm
            v = b.bit_length() - 1
            mm ^= b
            d = (adj[v] & m).bit_count()
            if d > maxd:
                maxd = d
                bv = v
        if bv < 0:
            break
        cover |= 1 << bv
        cnt += 1
        m &= ~(1 << bv)
    c = cover
    while c:
        b = c & -c
        v = b.bit_length() - 1
        c ^= b
        if adj[v] & mask & ~cover == 0:
            cover ^= b
            cnt -= 1
    return cnt


def exact(adj, mask, memo):
    if mask in memo:
        return memo[mask]
    bip = bipartite_colors(adj, mask)
    if bip is not None:
        res = matching_size(adj, bip[0], bip[1])
        memo[mask] = res
        return res
    k = mask.bit_count()
    if k > 2:
        deg_sum = 0
        mm = mask
        while mm:
            b = mm & -mm
            deg_sum += (adj[b.bit_length() - 1] & mask).bit_count()
            mm ^= b
        if deg_sum == k * (k - 1):
            memo[mask] = k - 1
            return k - 1
    best = greedy_ub(adj, mask)
    if matching_lb(adj, mask, best) >= best:
        memo[mask] = best
        return best
    seen = {}

    def search(mask, cost):
        nonlocal best
        while True:
            if cost >= best:
                return
            if not mask:
                best = cost
                return
            reduced = False
            mm = mask
            while mm:
                b = mm & -mm
                v = b.bit_length() - 1
                mm ^= b
                nb = adj[v] & mask
                d = nb.bit_count()
                if d == 0:
                    mask ^= b
                    reduced = True
                elif d == 1:
                    u = (nb & -nb).bit_length() - 1
                    cost += 1
                    mask &= ~(b | (1 << u))
                    reduced = True
                    break
                elif d == 2:
                    b1 = nb & -nb
                    a = b1.bit_length() - 1
                    b2 = nb ^ b1
                    bb = b2.bit_length() - 1
                    if (adj[a] >> bb) & 1:
                        cost += 2
                        mask &= ~(b | b1 | b2)
                        reduced = True
                        break
            if not reduced:
                break
        if not mask:
            if cost < best:
                best = cost
            return
        if cost >= best:
            return
        prev = seen.get(mask)
        if prev is not None and prev <= cost:
            return
        seen[mask] = cost
        comp = first_component(adj, mask)
        if comp != mask:
            val = cost + exact(adj, comp, memo) + exact(adj, mask & ~comp, memo)
            if val < best:
                best = val
            return
        maxd = -1
        bv = 0
        all_le2 = True
        mm = mask
        while mm:
            b = mm & -mm
            v = b.bit_length() - 1
            mm ^= b
            d = (adj[v] & mask).bit_count()
            if d > maxd:
                maxd = d
                bv = v
            if d > 2:
                all_le2 = False
        if all_le2:
            k = mask.bit_count()
            val = cost + (k + 1) // 2
            if val < best:
                best = val
            return
        if cost + matching_lb(adj, mask, best - cost) >= best:
            return
        search(mask & ~(1 << bv), cost + 1)
        if cost + maxd < best:
            nbmask = adj[bv] & mask
            search(mask & ~((1 << bv) | nbmask), cost + maxd)

    search(mask, 0)
    memo[mask] = best
    return best


def min_vc(adj, n):
    mask = 0
    for v in range(n):
        if adj[v]:
            mask |= 1 << v
    if not mask:
        return 0
    memo = {}
    total = 0
    m = mask
    while m:
        comp = first_component(adj, m)
        total += exact(adj, comp, memo)
        m &= ~comp
    return total


def solve_batch(data):
    nums = list(map(int, data.split()))
    if not nums:
        return []
    t = nums[0]
    idx = 1
    out = []
    for _ in range(t):
        n = nums[idx]
        m = nums[idx + 1]
        idx += 2
        adj = [0] * n
        for _ in range(m):
            u = nums[idx]
            v = nums[idx + 1]
            idx += 2
            adj[u] |= 1 << v
            adj[v] |= 1 << u
        out.append(min_vc(adj, n))
    return out


def main():
    in_dir = os.environ.get("MAKEFUN_INPUT_DIR") or "/input"
    out_dir = os.environ.get("MAKEFUN_OUTPUT_DIR") or "/output"
    try:
        names = os.listdir(in_dir)
    except OSError:
        names = []
    files = [name for name in names if name.endswith(".in")]
    if files:
        os.makedirs(out_dir, exist_ok=True)
        for name in files:
            with open(os.path.join(in_dir, name), "rb") as fh:
                data = fh.read()
            ans = solve_batch(data)
            out_name = name[:-3] + ".out"
            with open(os.path.join(out_dir, out_name), "wb") as fh:
                fh.write(("\n".join(map(str, ans)) + "\n").encode() if ans else b"")
        return
    data = sys.stdin.buffer.read()
    if data.strip():
        ans = solve_batch(data)
        sys.stdout.write("\n".join(map(str, ans)) + "\n" if ans else "")


if __name__ == "__main__":
    main()
