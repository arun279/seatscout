import {
  distinctFormats,
  type ListedFormats,
  type SeatScout,
} from "@seatscout/client";
import {
  ASKING,
  daysIn,
  formatNote,
  HORIZON,
  type Terms,
} from "@seatscout/view-logic";
import { type ReactElement, useEffect, useState } from "react";
import { Ghost } from "../design-system/button.js";
import { Chips } from "../design-system/chips.js";
import { Section } from "../design-system/field.js";
import { Type } from "../design-system/type.js";
import { clockAfter } from "../host/clock.js";

interface FormatProps {
  readonly draft: Terms;
  readonly seatscout: SeatScout;
  readonly today: string;
  readonly onChosen: (formats: readonly string[]) => void;
}

const statusOf = (
  draft: Terms,
  listed: ListedFormats | undefined,
  loading: boolean,
) => {
  if (!draft.movie || !draft.area) return "missing";
  if (loading) return "loading";
  if (!listed) return "idle";
  if (
    listed.status === "complete" &&
    !listed.names.length &&
    !draft.formats?.length
  )
    return "empty";
  return listed.status;
};

const actionOf = (
  status: ReturnType<typeof statusOf>,
  days: number,
  until: number | null | undefined,
) => {
  if (status === "idle") return `Load formats for ${days} days`;
  if (!until && (status === "partial" || status === "unreachable"))
    return "Retry formats";
  return undefined;
};

const useFormats = ({ draft, seatscout, today }: FormatProps) => {
  const { movie, area } = draft;
  const [dates] = useState(() => daysIn(draft, today));
  const [listed, setListed] = useState<ListedFormats>();
  const [loading, setLoading] = useState(dates.length <= HORIZON);

  useEffect(() => {
    if (!movie || !area || !loading) return;
    const controller = new AbortController();
    void seatscout
      .formats({ movie, area, dates }, controller.signal)
      .then((answer) => {
        if (controller.signal.aborted) return;
        setListed(answer);
        setLoading(false);
      });
    return () => controller.abort();
  }, [movie, area, dates, seatscout, loading]);

  return { listed, loading, load: () => setLoading(true), days: dates.length };
};

const unchecked = (
  listed: ListedFormats | undefined,
  chosen: readonly string[],
) => {
  if (!listed) return [];
  const found = new Set(listed.names.map((name) => name.toLowerCase()));
  return distinctFormats([
    ...listed.unavailable,
    ...chosen.filter((name) => !found.has(name.toLowerCase())),
  ]);
};

export const Formats = (props: FormatProps): ReactElement => {
  const { draft, onChosen } = props;
  const { formats = [] } = draft;
  const { listed, loading, load, days } = useFormats(props);
  const names = distinctFormats([...(listed?.names ?? []), ...formats]);
  const status = statusOf(draft, listed, loading);
  const until = listed?.refusedUntil;
  const action = actionOf(status, days, until);
  const note = formatNote(
    status,
    until ? clockAfter(until) : undefined,
    unchecked(listed, formats),
  );
  return (
    <Section label={ASKING.format}>
      {names.length > 0 && (
        <Chips
          chips={names.map((value) => ({ value, text: value }))}
          chosen={formats}
          onChosen={onChosen}
        />
      )}
      {note && (
        <Type
          accessibilityLiveRegion="polite"
          set="sentenceSmall"
          tone="silverDim"
        >
          {note}
        </Type>
      )}
      {action && <Ghost label={action} onPress={load} />}
    </Section>
  );
};
