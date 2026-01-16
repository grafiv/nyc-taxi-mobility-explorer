import pandas as pd

INPUT_CSV = "dataset.csv"
OUTPUT_CSV = "preagg.csv"

def main():
    usecols = [
        "tpep_pickup_datetime",
        "trip_distance",
        "fare_amount",
        "tip_amount",
        "PULocationID",
    ]

    df = pd.read_csv(INPUT_CSV, usecols=usecols, low_memory=False)

    df["tpep_pickup_datetime"] = pd.to_datetime(
        df["tpep_pickup_datetime"],
        errors="coerce",
        infer_datetime_format=True
    )

    df = df.dropna(subset=["tpep_pickup_datetime", "PULocationID"])

    df["Hours"] = df["tpep_pickup_datetime"].dt.hour.astype(int)
    df["Day of week"] = df["tpep_pickup_datetime"].dt.day_name()
    df["Month"] = df["tpep_pickup_datetime"].dt.month_name()
    df["Location"] = df["PULocationID"].astype(int)

    df["distance"] = pd.to_numeric(df["trip_distance"], errors="coerce")
    df["fare_tip"] = pd.to_numeric(df["fare_amount"], errors="coerce") + pd.to_numeric(df["tip_amount"], errors="coerce")

    agg = (
        df.groupby(["Hours", "Day of week", "Month", "Location"], as_index=False)
          .agg(
              **{
                  "Total Trips": ("Location", "size"),
                  "Avg Distance": ("distance", "mean"),
                  "Avg Fare & Tip": ("fare_tip", "mean"),
              }
          )
    )

    agg["Avg Distance"] = agg["Avg Distance"].fillna(0)
    agg["Avg Fare & Tip"] = agg["Avg Fare & Tip"].fillna(0)

    agg.to_csv(OUTPUT_CSV, index=False)
    print(f"✅ Wrote {OUTPUT_CSV} with {len(agg):,} rows")

if __name__ == "__main__":
    main()
