from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest

CORPORATE_ACTION_EXCLUSIONS = {
    ("RELIANCE", "2024-10-28"): "Corporate Action Exclusion (RELIANCE bonus issue ex-date, 28 Oct 2024)",
    ("HDFCBANK", "2025-08-26"): "Corporate Action Exclusion (HDFCBANK bonus issue ex-date, 26 Aug 2025)",
}

ML_FEATURES = [
    "daily_return",
    "volume_ratio",
    "rolling_volatility",
    "return_z_score",
    "price_z_score",
    "volume_z_score",
    "price_range_pct",
    "volatility_ratio",
]


@dataclass
class PipelineOutput:
    df: pd.DataFrame
    validation: dict[str, Any]
    ml_stats: dict[str, Any]


def process_nse_csv_files(file_paths: list[Path]) -> PipelineOutput:
    """Load, validate, engineer features, evaluate rule engine, and run Isolation Forest."""
    frames: list[pd.DataFrame] = []
    errors: list[str] = []
    raw_rows = 0

    for fp in file_paths:
        raw = pd.read_csv(fp)
        raw_rows += len(raw)
        col_map = {c.strip().lower().replace(" ", "").replace("_", ""): c for c in raw.columns}
        date_col = next((col_map[k] for k in ["date", "timestamp", "tradingdate", "tradedate"] if k in col_map), None)
        sym_col = next((col_map[k] for k in ["symbol", "ticker", "scrip", "stock", "security"] if k in col_map), None)
        close_col = next((col_map[k] for k in ["close", "closeprice", "adjclose", "ltp"] if k in col_map), None)
        vol_col = next((col_map[k] for k in ["volume", "tottrdqty", "totaltradedquantity", "qty"] if k in col_map), None)
        open_col = next((col_map[k] for k in ["open", "openprice"] if k in col_map), None)
        high_col = next((col_map[k] for k in ["high", "highprice"] if k in col_map), None)
        low_col = next((col_map[k] for k in ["low", "lowprice"] if k in col_map), None)

        if not date_col or not close_col or not vol_col:
            errors.append(f"{fp.name}: Missing required Date/Close/Volume columns.")
            continue

        norm = pd.DataFrame()
        norm["date"] = pd.to_datetime(raw[date_col], errors="coerce").dt.strftime("%Y-%m-%d")
        norm["symbol"] = (
            raw[sym_col].astype(str).str.strip().str.upper().str.replace(r"\.(NS|BO)$", "", regex=True)
            if sym_col
            else fp.stem.upper()
        )
        norm["close"] = pd.to_numeric(raw[close_col], errors="coerce")
        norm["volume"] = pd.to_numeric(raw[vol_col], errors="coerce")
        norm["open"] = pd.to_numeric(raw[open_col], errors="coerce") if open_col else norm["close"]
        norm["high"] = pd.to_numeric(raw[high_col], errors="coerce") if high_col else norm["close"]
        norm["low"] = pd.to_numeric(raw[low_col], errors="coerce") if low_col else norm["close"]
        frames.append(norm)

    if not frames:
        raise ValueError("; ".join(errors) or "No valid CSV files loaded.")

    df = pd.concat(frames, ignore_index=True)
    before_na = len(df)
    df = df.dropna(subset=["date", "symbol", "open", "high", "low", "close", "volume"])
    df = df[(df["close"] > 0) & (df["volume"] >= 0)]
    missing_dropped = before_na - len(df)

    before_dedup = len(df)
    df = df.drop_duplicates(subset=["symbol", "date"], keep="first")
    duplicates_detected = before_dedup - len(df)

    df = df.sort_values(["symbol", "date"]).reset_index(drop=True)

    # Rolling indicators per symbol
    grp = df.groupby("symbol", group_keys=False)
    df["daily_return"] = grp["close"].pct_change()
    df["price_range_pct"] = ((df["high"] - df["low"]) / df["close"]) * 100.0
    df["price_z_score"] = grp["close"].transform(lambda s: (s - s.rolling(20).mean()) / s.rolling(20).std())
    df["volume_ratio"] = grp["volume"].transform(lambda s: s / s.rolling(20).mean())
    df["volume_z_score"] = grp["volume"].transform(lambda s: (s - s.rolling(20).mean()) / s.rolling(20).std())
    df["rolling_volatility"] = grp["daily_return"].transform(lambda s: s.rolling(20).std())
    df["return_z_score"] = grp["daily_return"].transform(
        lambda s: (s - s.rolling(20).mean()) / s.rolling(20).std()
    )
    long_vol = grp["daily_return"].transform(lambda s: s.rolling(90).std())
    df["volatility_ratio"] = df["rolling_volatility"] / long_vol.replace(0, np.nan)

    # Corporate action exclusions
    df["corporate_action_excluded"] = [
        (sym, dt) in CORPORATE_ACTION_EXCLUSIONS for sym, dt in zip(df["symbol"], df["date"])
    ]
    df["corporate_action_reason"] = [
        CORPORATE_ACTION_EXCLUSIONS.get((sym, dt)) for sym, dt in zip(df["symbol"], df["date"])
    ]

    # Rule-Based Engine
    df["price_anomaly_flag"] = (~df["corporate_action_excluded"]) & (df["return_z_score"].abs() >= 3.0)
    df["volume_anomaly_flag"] = (~df["corporate_action_excluded"]) & (df["volume_z_score"] >= 3.0)

    def assign_tier(row: pd.Series) -> str:
        if row["corporate_action_excluded"]:
            return "Corporate Action"
        if row["price_anomaly_flag"] and row["volume_anomaly_flag"]:
            return "High Priority"
        if row["price_anomaly_flag"] or row["volume_anomaly_flag"]:
            return "Watch"
        return "Normal"

    df["alert_tier"] = df.apply(assign_tier, axis=1)

    complete_mask = (~df["corporate_action_excluded"]) & df[ML_FEATURES].notna().all(axis=1)
    df["eligibility"] = np.where(
        df["corporate_action_excluded"],
        "Corporate Action Excluded",
        np.where(complete_mask, "Eligible", "Warm-up / Incomplete"),
    )

    # Isolation Forest strictly on complete-case financial features (never rule/tier labels)
    df["ml_output"] = "Excluded"
    df["ml_decision_score"] = np.nan
    df["ml_anomaly_score"] = np.nan

    if complete_mask.sum() > 0:
        X = df.loc[complete_mask, ML_FEATURES].to_numpy(dtype=float)
        model = IsolationForest(n_estimators=300, contamination=0.02, random_state=42)
        preds = model.fit_predict(X)
        dec_scores = model.decision_function(X)
        raw_scores = -model.score_samples(X)
        df.loc[complete_mask, "ml_output"] = np.where(preds == -1, "Anomaly", "Normal")
        df.loc[complete_mask, "ml_decision_score"] = np.round(dec_scores, 6)
        df.loc[complete_mask, "ml_anomaly_score"] = np.round(raw_scores, 6)

    validation = {
        "rawRowsRead": raw_rows,
        "validatedObservations": int(len(df)),
        "completeCaseMlCount": int(complete_mask.sum()),
        "securitiesCount": int(df["symbol"].nunique()),
        "duplicatesDetected": int(duplicates_detected),
        "missingValueRowsDropped": int(missing_dropped),
        "validationErrors": errors,
    }
    ml_stats = {
        "model": "Isolation Forest",
        "nEstimators": 300,
        "contamination": 0.02,
        "randomState": 42,
        "completeCaseCount": int(complete_mask.sum()),
        "anomalyCount": int((df["ml_output"] == "Anomaly").sum()),
    }
    return PipelineOutput(df=df, validation=validation, ml_stats=ml_stats)
