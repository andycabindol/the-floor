import type { Category, TriviaQuestion } from "./types";
import type { Difficulty } from "../engine/types";

export type CategoryRow = {
  id: string;
  name: string;
  group_name: Category["group"];
  icon: string;
  description: string;
  enabled: boolean;
  allows_text: boolean;
  sort_order: number;
  cover_url: string | null;
};

export type QuestionRow = {
  id: string;
  category_id: string;
  answer: string;
  alternates: string[];
  difficulty: Difficulty;
  image_url: string;
  remote_url: string | null;
  thumb_url: string | null;
  width: number | null;
  height: number | null;
  creator: string;
  source_url: string;
  license: string;
  license_url: string;
  attribution_required: boolean;
  verified: boolean;
  disabled: boolean;
  sort_order: number;
};

export const categoryToRow = (c: Category): CategoryRow => ({
  id: c.id,
  name: c.name,
  group_name: c.group,
  icon: c.icon,
  description: c.description,
  enabled: c.enabled,
  allows_text: c.allowsText,
  sort_order: c.sortOrder,
  cover_url: c.coverUrl,
});

export const rowToCategory = (r: CategoryRow): Category => ({
  id: r.id,
  name: r.name,
  group: r.group_name,
  icon: r.icon,
  description: r.description,
  enabled: r.enabled,
  allowsText: r.allows_text,
  sortOrder: r.sort_order,
  coverUrl: r.cover_url,
});

export const questionToRow = (q: TriviaQuestion): QuestionRow => ({
  id: q.id,
  category_id: q.categoryId,
  answer: q.answer,
  alternates: q.alternates,
  difficulty: q.difficulty,
  image_url: q.imageUrl,
  remote_url: q.remoteUrl,
  thumb_url: q.thumbUrl,
  width: q.width,
  height: q.height,
  creator: q.creator,
  source_url: q.sourceUrl,
  license: q.license,
  license_url: q.licenseUrl,
  attribution_required: q.attributionRequired,
  verified: q.verified,
  disabled: q.disabled,
  sort_order: q.sortOrder,
});

export const rowToQuestion = (r: QuestionRow): TriviaQuestion => ({
  id: r.id,
  categoryId: r.category_id,
  answer: r.answer,
  alternates: r.alternates ?? [],
  difficulty: r.difficulty,
  imageUrl: r.image_url,
  remoteUrl: r.remote_url,
  thumbUrl: r.thumb_url,
  width: r.width,
  height: r.height,
  creator: r.creator,
  sourceUrl: r.source_url,
  license: r.license,
  licenseUrl: r.license_url,
  attributionRequired: r.attribution_required,
  verified: r.verified,
  disabled: r.disabled,
  sortOrder: r.sort_order,
});
