import { NotFoundError } from "../domain/errors.ts";
import type { Sql } from "./client.ts";

export function episodeFilter(sql: Sql, ids: string[] | undefined) {
  return ids === undefined ? sql`true` : sql`episode.id = ANY(${ids}::uuid[])`;
}

export interface SearchFilterOption {
  id: string;
  label: string;
}

export async function searchFilterOptions(
  sql: Sql,
  podcastId: string,
  episodeIds?: string[],
): Promise<{
  episodes: SearchFilterOption[];
  people: (SearchFilterOption & { episodeIds: string[] })[];
}> {
  const podcast = await sql`SELECT id FROM podcasts WHERE id = ${podcastId}`;
  if (!podcast[0]) throw new NotFoundError("Podcast");

  const episodes = await sql`
    SELECT episode.id, episode.title AS label
    FROM episodes episode
    WHERE episode.podcast_id = ${podcastId}
      AND NOT episode.rag_excluded
      AND EXISTS (
        SELECT 1 FROM content_chunks chunk
        WHERE chunk.episode_id = episode.id
          AND chunk.processing_run_id = episode.active_processing_run_id
      )
    ORDER BY episode.published_at DESC NULLS LAST, episode.created_at DESC
  `;
  const available = new Set(episodes.map((episode) => String(episode.id)));
  if (episodeIds?.some((id) => !available.has(id))) {
    throw new NotFoundError("Prohledatelná epizoda");
  }

  const people = await sql<(SearchFilterOption & { episodeIds: string[] })[]>`
    SELECT person.id, person.display_name AS label, array_agg(DISTINCT episode.id) AS episode_ids
    FROM persons person
    JOIN utterances utterance ON utterance.person_id = person.id
    JOIN episodes episode
      ON episode.id = utterance.episode_id
      AND episode.active_processing_run_id = utterance.processing_run_id
    WHERE episode.podcast_id = ${podcastId}
      AND NOT episode.rag_excluded
      AND ${episodeFilter(sql, episodeIds)}
      AND EXISTS (
        SELECT 1 FROM content_chunks chunk
        WHERE chunk.episode_id = episode.id
          AND chunk.processing_run_id = episode.active_processing_run_id
      )
    GROUP BY person.id
    ORDER BY label
  `;
  return {
    episodes: episodes.map((episode) => ({
      id: String(episode.id),
      label: String(episode.label),
    })),
    people: [...people],
  };
}
