import sys
import os
import glob
import heapq


def solve():
    data = b""
    out_path = None
    files = sorted(glob.glob("/input/*.in")) if os.path.isdir("/input") else []
    if files:
        in_path = files[0]
        with open(in_path, "rb") as f:
            data = f.read()
        base = os.path.splitext(os.path.basename(in_path))[0]
        os.makedirs("/output", exist_ok=True)
        out_path = f"/output/{base}.out"
    elif len(sys.argv) > 1:
        with open(sys.argv[1], "rb") as f:
            data = f.read()
        if len(sys.argv) > 2:
            out_path = sys.argv[2]
    else:
        data = sys.stdin.buffer.read()
        if len(sys.argv) > 2:
            out_path = sys.argv[2]

    if not data:
        if out_path:
            with open(out_path, "w") as f:
                f.write("")
        return

    nums = list(map(int, data.split()))
    p = 0
    n_nums = len(nums)
    if n_nums == 0:
        if out_path:
            with open(out_path, "w") as f:
                f.write("")
        return
    t = nums[p]
    p += 1

    out_lines = []
    out_append = out_lines.append
    INF = 10 ** 18
    heappush = heapq.heappush
    heappop = heapq.heappop

    for _ in range(t):
        if p >= n_nums:
            break
        n = nums[p]
        m = nums[p + 1]
        s = nums[p + 2]
        p += 3

        # Size n+1 absorbs both 0-based (0..n-1) and 1-based (1..n)
        # labellings: the unused sentinel node stays unreachable, so
        # reachable count and distance sum are identical either way.
        size = n + 1
        adj = [[] for _ in range(size)]
        appenders = [lst.append for lst in adj]

        hubs = nums[p:p + s]
        p += s

        for _i in range(m):
            u = nums[p]
            v = nums[p + 1]
            w = nums[p + 2]
            p += 3
            if u != v and 0 <= u <= n and 0 <= v <= n:
                appenders[u]((v, w))

        dist = [INF] * size
        heap = []
        for h in hubs:
            if 0 <= h <= n and dist[h] != 0:
                dist[h] = 0
                heappush(heap, (0, h))

        while heap:
            d, u = heappop(heap)
            if d != dist[u]:
                continue
            for v, w in adj[u]:
                nd = d + w
                if nd < dist[v]:
                    dist[v] = nd
                    heappush(heap, (nd, v))

        cnt_inf = dist.count(INF)
        reachable = size - cnt_inf
        total = sum(dist) - INF * cnt_inf
        out_append(f"{reachable} {total}")

    out = "\n".join(out_lines)
    if out_path:
        parent = os.path.dirname(out_path)
        if parent:
            os.makedirs(parent, exist_ok=True)
        with open(out_path, "w") as f:
            f.write(out + ("\n" if out else ""))
    else:
        sys.stdout.write(out + ("\n" if out else ""))


if __name__ == "__main__":
    solve()
