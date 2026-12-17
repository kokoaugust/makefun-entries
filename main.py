import sys
import os
import glob
import heapq


def solve():
    data = b""
    if len(sys.argv) > 1:
        with open(sys.argv[1], "rb") as f:
            data = f.read()
    elif os.path.isdir("/input"):
        files = sorted(glob.glob("/input/*.in"))
        if files:
            with open(files[0], "rb") as f:
                data = f.read()
        else:
            data = sys.stdin.buffer.read()
    else:
        data = sys.stdin.buffer.read()

    if not data:
        return

    nums = list(map(int, data.split()))
    p = 0
    n_nums = len(nums)
    if n_nums == 0:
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
    if len(sys.argv) > 2:
        with open(sys.argv[2], "w") as f:
            f.write(out + ("\n" if out else ""))
    else:
        sys.stdout.write(out + ("\n" if out else ""))


if __name__ == "__main__":
    solve()
