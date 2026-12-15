import type { RecentSearch, SeatScout } from "@seatscout/client";
import { type Terms, valuesOf } from "@seatscout/view-logic";
import { useEffect, useRef, useState } from "react";

export const useRemembered = (
  seatscout: SeatScout,
): readonly RecentSearch[] | undefined => {
  const [remembered, setRemembered] = useState<readonly RecentSearch[]>();

  useEffect(() => {
    const read = () => {
      void seatscout.recent.remembered().then(setRemembered);
    };
    read();
    return seatscout.recent.subscribe(read);
  }, [seatscout]);

  return remembered;
};

export const useRememberWhenSettled = (
  seatscout: SeatScout,
  terms: Terms,
  settled: boolean,
): void => {
  const last = useRef<string | undefined>(undefined);
  useEffect(() => {
    const { movie, area } = terms;
    if (!settled || !movie || !area) {
      last.current = undefined;
      return;
    }
    const search = { ...terms, movie, area, dates: valuesOf(terms) };
    const key = JSON.stringify(search);
    if (key === last.current) return;
    last.current = key;
    void seatscout.recent.remember(search);
  }, [seatscout, settled, terms]);
};
