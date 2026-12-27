import os

LINE = (
    "Whisk 200g flour, 2 tsp baking powder, 1/2 tsp soda, 1 tbsp sugar, salt, "
    "250ml buttermilk, 1 egg, 30g melted butter; rest 10 min, fry on medium "
    "till bubbles pop, flip once, serve with brown butter."
)


def main():
    out_dir = os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, "entry.txt"), "w", encoding="utf-8") as f:
        f.write(LINE + "\n")


if __name__ == "__main__":
    main()
