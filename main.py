"""Technically True: The Late Excuse Open — entry.

Writes a single-line late excuse to /output/entry.txt.
The excuse is literally true by definition: "shortest" measures
distance, not minutes — so taking the shortest route says
nothing about arriving on time.
"""

from pathlib import Path

ENTRY = "Sorry I'm late. I took the shortest route here. Shortest measures distance, not minutes."


def main() -> None:
    output_path = Path("/output/entry.txt")
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(ENTRY + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
