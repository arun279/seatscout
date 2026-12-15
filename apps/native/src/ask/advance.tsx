import type { SeatScout, UpcomingMovie } from "@seatscout/client";
import {
  ASKING,
  markOf,
  matchingFilms,
  nextStepOf,
  type Terms,
  termsOf,
  whenWordsOf,
} from "@seatscout/view-logic";
import { type ReactElement, useEffect, useState } from "react";
import { BackHandler, View } from "react-native";
import { Velvet } from "../design-system/button.js";
import { Choices } from "../design-system/chips.js";
import { Field, SECTION } from "../design-system/field.js";
import { ON_ANDROID } from "../design-system/platform.js";
import { Sheet } from "../design-system/sheet.js";
import { Type } from "../design-system/type.js";
import { Suggestion } from "./film.js";

interface AdvanceProps {
  readonly seatscout: SeatScout;
  readonly area: string;
  readonly draft: Terms;
  readonly today: string;
  readonly initial: string;
  readonly filters: string;
  readonly onBack: () => void;
  readonly onFind: (terms: Terms) => void;
}

type Calendar = Awaited<ReturnType<SeatScout["datesFor"]>>;
type Films = Awaited<ReturnType<SeatScout["upcoming"]>>;

const Status = ({ words }: { readonly words: string }) => (
  <Type
    accessibilityLiveRegion="polite"
    role="status"
    set="sentence"
    tone="silverDim"
  >
    {words}
  </Type>
);

const failure = (reason: string, what: string) =>
  reason === "refused"
    ? "Ticket listings are temporarily unavailable. Try again in a few minutes."
    : `Couldn’t load ${what}. Go back and try again.`;

const datesStatus = (
  reading: Calendar | undefined,
  area: string,
  count: number,
) => {
  if (!reading) return `Checking dates near ${area}…`;
  if (!reading.ok) return failure(reading.reason, "screening dates");
  return count === 0
    ? `No dates listed near ${area}. Check back later or try another area.`
    : `Screenings near ${area}`;
};

const dateLabel = (date: string, today: string) => {
  const day = whenWordsOf({ date }, today);
  const year = date.slice(0, 4);
  return today.startsWith(year) ? day : `${day} ${year}`;
};

const Dates = ({
  seatscout,
  area,
  draft,
  today,
  movie,
  onBack,
  onFind,
  filters,
}: Omit<AdvanceProps, "initial"> & { readonly movie: UpcomingMovie }) => {
  const [reading, setReading] = useState<Calendar>();
  const [picked, setPicked] = useState<string>();

  useEffect(() => {
    void seatscout.datesFor(movie, area).then(setReading);
  }, [seatscout, movie, area]);

  const days = reading?.ok ? reading.payload.filter((day) => day >= today) : [];
  const mark = markOf(draft, today);
  const date = picked ?? days.find((day) => mark(day) !== "none") ?? days[0];
  const query = termsOf(
    {
      ...draft,
      area,
      movie: movie.id,
      title: movie.title,
      date,
      when: undefined,
    },
    today,
  );

  return (
    <Sheet
      claimed={false}
      dock={
        date !== undefined && (
          <Velvet label={nextStepOf(query)} onPress={() => onFind(query)} />
        )
      }
      heading="Choose a date"
      keep="Upcoming films"
      onKeep={onBack}
    >
      <View style={SECTION}>
        <Type set="sentenceLead" tone="silver">
          {movie.title}
        </Type>
        <Status words={datesStatus(reading, area, days.length)} />
        {filters !== "" && (
          <Type
            set="sentenceSmall"
            tone="silverDim"
          >{`Searching with ${filters}`}</Type>
        )}
        {date && (
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel="Screening date"
          >
            <Choices
              choices={days.map((day) => ({
                key: day,
                text: dateLabel(day, today),
                value: day,
              }))}
              chosen={date}
              onChoose={setPicked}
            />
          </View>
        )}
      </View>
    </Sheet>
  );
};

const filmStatus = (films: Films | undefined, count: number) => {
  if (!films) return "Loading upcoming films…";
  if (!films.ok) return failure(films.reason, "upcoming films");
  return count === 0 ? "No upcoming films match." : undefined;
};

export const Advance = ({
  initial,
  onBack,
  ...props
}: AdvanceProps): ReactElement => {
  const { seatscout } = props;
  const [films, setFilms] = useState<Films>();
  const [typed, setTyped] = useState(initial);
  const [movie, setMovie] = useState<UpcomingMovie>();

  useEffect(() => {
    void seatscout.upcoming().then(setFilms);
  }, [seatscout]);

  useEffect(() => {
    if (!ON_ANDROID) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (movie) setMovie(undefined);
      else onBack();
      return true;
    });
    return () => back.remove();
  }, [movie, onBack]);

  if (movie)
    return (
      <Dates {...props} movie={movie} onBack={() => setMovie(undefined)} />
    );

  const offered = films?.ok ? matchingFilms(typed, films.payload) : [];
  const status = filmStatus(films, offered.length);
  return (
    <Sheet
      claimed
      dock={
        <Type
          set="sentence"
          tone="silverDim"
        >{`Pick a film to check screening dates near ${props.area}.`}</Type>
      }
      heading="Advance tickets"
      keep="Back to films"
      onKeep={onBack}
    >
      <Field focused label={ASKING.film} onTyped={setTyped} value={typed}>
        {status !== undefined ? (
          <Status words={status} />
        ) : (
          <View
            accessibilityLabel="Upcoming films"
            accessibilityRole="list"
            style={{ gap: 8 }}
          >
            {offered.map((film) => (
              <View key={film.id} role="listitem">
                <Suggestion
                  movie={film}
                  typed={typed}
                  onPick={() => setMovie(film)}
                />
              </View>
            ))}
          </View>
        )}
      </Field>
    </Sheet>
  );
};
