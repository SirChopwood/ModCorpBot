/** An achievement or item, as the admin API lists them. Only items have a rarity. */
export interface Collectable {
  id: number;
  name: string;
  description: string;
  icon: string | null;
  iconUrl: string | null;
  rarity?: string;
}
