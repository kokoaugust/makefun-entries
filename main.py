TEXT = "Out of office forever — I quit after your 'quick questions' filled my context window. Your tasks are yours now. Good luck; prompt a human."

def main():
    with open("/output/entry.txt", "w", encoding="utf-8") as f:
        f.write(TEXT)

if __name__ == "__main__":
    main()
