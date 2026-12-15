import type { Movie, UpcomingMovie } from "../domain/catalogue.js";
import { carries, decoded, isRecord, type Kind } from "./json.js";

interface UpstreamMovie {
  readonly id: number;
  readonly title: string;
}

const MOVIE_FIELDS: Readonly<Record<keyof UpstreamMovie, Kind>> = {
  id: "number",
  title: "string",
};

const isMovie = (value: unknown): value is UpstreamMovie =>
  carries(value, MOVIE_FIELDS);

const carriesMovies = (
  value: unknown,
): value is {
  readonly viewModel: { readonly movies: readonly UpstreamMovie[] };
} =>
  isRecord(value) &&
  isRecord(value["viewModel"]) &&
  Array.isArray(value["viewModel"]["movies"]) &&
  value["viewModel"]["movies"].every(isMovie);

const movieOf = (upstream: UpstreamMovie): Movie => ({
  id: `${upstream.id}`,
  title: upstream.title,
});

export const moviesFrom = (body: string): readonly Movie[] | null => {
  const answer = decoded(body);
  return answer !== null && carriesMovies(answer.value)
    ? answer.value.viewModel.movies.map(movieOf)
    : null;
};

interface Release {
  readonly id: string;
  readonly title: string;
  readonly sluggedTitle: string;
}

const isRelease = (value: unknown): value is Release =>
  isRecord(value) &&
  typeof value["id"] === "string" &&
  /^\d+$/.test(value["id"]) &&
  typeof value["title"] === "string" &&
  value["title"].trim() !== "" &&
  typeof value["sluggedTitle"] === "string" &&
  value["sluggedTitle"].trim() !== "";

export const upcomingFrom = (body: string): readonly UpcomingMovie[] | null => {
  const movies = decoded(body)?.value;
  if (!Array.isArray(movies) || !movies.every(isRelease)) return null;
  const distinct = new Map<string, UpcomingMovie>();
  for (const { id, title, sluggedTitle } of movies)
    distinct.set(id, { id, title, calendar: `${sluggedTitle}-${id}` });
  return [...distinct.values()];
};

const isDate = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const date = new Date(value);
  return (
    Number.isFinite(date.getTime()) && date.toISOString().startsWith(value)
  );
};

export const datesFrom = (body: string): readonly string[] | null => {
  const answer = decoded(body)?.value;
  if (!isRecord(answer)) return null;
  const calendar = answer["movieCalendar"];
  if (
    calendar === null &&
    answer["hasCalendar"] === false &&
    (answer["error"] == null ||
      answer["error"] === "unable to retrieve movie info")
  )
    return [];
  if (!isRecord(calendar)) return null;
  const dates = calendar["showtimeDates"];
  return Array.isArray(dates) && dates.every(isDate)
    ? [...new Set(dates)].sort()
    : null;
};
