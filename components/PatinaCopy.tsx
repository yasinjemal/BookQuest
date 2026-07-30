"use client";

import type { CSSProperties } from "react";
import { useMemo } from "react";
import { derivePatinaMarks, type PatinaLedger } from "@/lib/patina";
import type { ReadingUnitOutline } from "@/lib/reading-types";
import styles from "./PatinaCopy.module.css";

/**
 * The wear a copy has accrued, drawn on the fore-edge and spine only. Nothing
 * here ever renders over the reading column, and the layer is decorative: the
 * meaning lives in the Copy history panel.
 */
export default function PatinaCopy({
  ledger,
  outline,
  seed,
}: {
  ledger: PatinaLedger;
  outline: readonly ReadingUnitOutline[];
  seed: string;
}) {
  const marks = useMemo(() => derivePatinaMarks(ledger, outline, { seed }), [ledger, outline, seed]);
  if (marks.bands.length === 0 && marks.creases.length === 0) return null;

  const style = { "--patina-soften": marks.soften } as CSSProperties;
  return (
    <span className={styles.copy} style={style} aria-hidden="true">
      <span className={styles.foreEdge}>
        {marks.bands.map((band) => (
          <i
            key={`band-${band.start}`}
            style={{
              top: `${band.start * 100}%`,
              height: `${Math.max(0.4, (band.end - band.start) * 100)}%`,
              opacity: band.alpha,
            }}
          />
        ))}
      </span>
      <span className={styles.spine}>
        {marks.creases.map((crease) => (
          <i
            key={`crease-${crease.position}`}
            style={{
              top: `${crease.position * 100}%`,
              opacity: 0.16 + crease.depth * 0.5,
              width: `${34 + crease.depth * 52}%`,
              left: `${8 + crease.jitter * 14}%`,
              transform: `rotate(${(crease.jitter - 0.5) * 1.6}deg)`,
            }}
          />
        ))}
      </span>
    </span>
  );
}
