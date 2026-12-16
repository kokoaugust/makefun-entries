TEXT = "Hi bestie, your account here. At 2:13 AM you paid $64.20 for solo 'emergency' hotpot + $9 tip for vibes. Balance: $3.14. I made the delivery driver your emergency contact."

def main():
    import os
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(TEXT)

if __name__ == "__main__":
    main()
