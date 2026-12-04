import type { Difficulty } from "@/engine/types";

export type CategoryGroup = "everyday" | "pop" | "filipino" | "holiday" | "custom";

export const GROUP_LABELS: Record<CategoryGroup, string> = {
  everyday: "Everyday Knowledge",
  pop: "Pop Culture",
  filipino: "Filipino",
  holiday: "Christmas",
  custom: "Custom",
};

export interface Category {
  id: string;
  name: string;
  group: CategoryGroup;
  icon: string;
  description: string;
  enabled: boolean;
  /** Brand/flag categories may show text in the image. */
  allowsText: boolean;
  sortOrder: number;
  coverUrl: string | null;
}

export interface TriviaQuestion {
  id: string;
  categoryId: string;
  answer: string;
  alternates: string[];
  difficulty: Difficulty;
  imageUrl: string;
  /** The original remote URL when the image has been cached locally or in storage. */
  remoteUrl: string | null;
  thumbUrl: string | null;
  width: number | null;
  height: number | null;
  creator: string;
  sourceUrl: string;
  license: string;
  licenseUrl: string;
  attributionRequired: boolean;
  verified: boolean;
  disabled: boolean;
  sortOrder: number;
}

export interface ContentBundle {
  categories: Category[];
  questions: TriviaQuestion[];
}

export interface CategorySummary extends Category {
  total: number;
  playable: number;
  byDifficulty: Record<Difficulty, number>;
  unusedThisGame?: number;
}
