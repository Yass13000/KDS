// Retrouver le groupe d'options (réglages cuisine : affiché ou non, ordre, nom) d'une option de commande.
//
// Trois familles de numéros vivent dans la base et se chevauchent : un groupe, une option et un
// produit peuvent tous porter le n° 200. Elles sont rangées dans trois tables séparées et ne sont
// JAMAIS cherchées l'une à la place de l'autre.
//
// Incident corrigé (Big Unk's, déc. 2026) : le produit n° 200 (7 Up Mojito, boisson cachée en
// cuisine) était lu comme l'option n° 200 (Tenders Lemon Pepper, affichée), et la boisson
// apparaissait sur le KDS.
//
// Ce fichier n'importe rien : il est testé tel quel (npm test).

export interface GroupMeta {
  id: string | number;
  name: string;
  sort_kds: number;
  hide_if_solo: boolean;
  show_on_kds: boolean;
}

export interface OptionGroupMapping {
  /** n° de groupe (option_groups.id) → groupe */
  groups: Record<string, GroupMeta>;
  /** n° d'option (options.id, lié par option_group_links) → ses groupes (une option peut servir à plusieurs) */
  options: Record<string, GroupMeta[]>;
  /** n° de produit (product.id, « dyn_X » dans les commandes) → ses groupes */
  products: Record<string, GroupMeta[]>;
  /** n° du produit commandé (le menu) → n° des groupes qu'il propose (product_option_groups) */
  menus: Record<string, string[]>;
}

export const emptyOptionGroupMapping = (): OptionGroupMapping => ({ groups: {}, options: {}, products: {}, menus: {} });

export interface OptionRef {
  groupId?: string;
  optionId?: string;
  productId?: string;
}

const NUMERIC = /^\d+$/;
const clean = (v: unknown): string => (v === undefined || v === null ? '' : String(v).trim());

/** Ce que désigne une option de commande : son groupe explicite, une option ou un produit */
export const optionRef = (opt: unknown): OptionRef => {
  if (!opt || typeof opt !== 'object') return {};
  const o = opt as Record<string, unknown>;
  const ref: OptionRef = {};

  const groupId = clean(o.option_group_id ?? o.group_id ?? o.groupId);
  if (NUMERIC.test(groupId)) ref.groupId = groupId;

  const id = clean(o.id);
  if (id.startsWith('dyn_')) {
    const productId = id.slice(4);
    if (NUMERIC.test(productId)) ref.productId = productId;
  } else if (NUMERIC.test(id)) {
    ref.optionId = id;
  }
  // « sans_X » (ingrédient retiré) et autres formats : ni option ni produit

  const original = clean(o.original_product_id);
  if (!ref.productId && NUMERIC.test(original)) ref.productId = original;

  return ref;
};

/** Toutes les références présentes dans des lignes de commande (pour charger juste ce qu'il faut) */
export const collectOptionRefs = (
  items: unknown[]
): { groupIds: string[]; optionIds: string[]; productIds: string[]; menuIds: string[] } => {
  const menuIds = new Set<string>();
  const groupIds = new Set<string>();
  const optionIds = new Set<string>();
  const productIds = new Set<string>();

  const visit = (list: unknown) => {
    if (!Array.isArray(list)) return;
    list.forEach((o) => {
      if (!o || typeof o !== 'object') return;
      const rec = o as Record<string, unknown>;
      const ref = optionRef(rec);
      if (ref.groupId) groupIds.add(ref.groupId);
      if (Array.isArray(rec.options)) {
        // Sous-groupe imbriqué : son id est celui du groupe, pas d'une option
        visit(rec.options);
        return;
      }
      if (ref.optionId) optionIds.add(ref.optionId);
      if (ref.productId) productIds.add(ref.productId);
    });
  };

  (items || []).forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const it = item as Record<string, unknown>;
    const menuId = itemProductId(it);
    if (menuId) menuIds.add(menuId);
    visit(it.selectedSubOptions);
    visit(it.options);
    visit(it.flatOptions);
    visit(it.directSubOptions);
    visit(it.boissonSubChoices);
    visit(it.accompagnementSubChoices);
    if (it.selections && typeof it.selections === 'object' && !Array.isArray(it.selections)) {
      Object.entries(it.selections as Record<string, unknown>).forEach(([key, val]) => {
        if (NUMERIC.test(key)) groupIds.add(key);
        visit(val);
      });
    }
  });

  return { groupIds: [...groupIds], optionIds: [...optionIds], productIds: [...productIds], menuIds: [...menuIds] };
};

/** n° du produit commandé (le menu qui porte les options) */
export const itemProductId = (item: unknown): string | undefined => {
  if (!item || typeof item !== 'object') return undefined;
  const it = item as Record<string, unknown>;
  const product = it.product && typeof it.product === 'object' ? (it.product as Record<string, unknown>) : undefined;
  const id = clean(product?.id ?? it.product_id ?? it.productId);
  return NUMERIC.test(id) ? id : undefined;
};

export interface GroupRow {
  id: string | number;
  name?: string | null;
  sort_kds?: number | null;
  hide_if_solo?: boolean | null;
  show_on_kds?: boolean | null;
  product_overrides?: unknown;
  target_category_name?: string | null;
  target_subcategory_id?: string | number | null;
}
export interface LinkRow { option_id: string | number | null; group_id: string | number | null }
export interface MenuGroupRow { product_id: string | number | null; option_group_id: string | number | null }
export interface ProductRow { id: string | number; category?: string | null; subcategory_id?: string | number | null }

const parseObject = (data: unknown): Record<string, unknown> => {
  if (data && typeof data === 'object' && !Array.isArray(data)) return data as Record<string, unknown>;
  if (typeof data === 'string') {
    try {
      const parsed = JSON.parse(data);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
};

const byId = (a: { id: string | number }, b: { id: string | number }) => Number(a.id) - Number(b.id);
const addGroup = (table: Record<string, GroupMeta[]>, key: string, meta: GroupMeta) => {
  const list = table[key] || (table[key] = []);
  if (!list.includes(meta)) list.push(meta);
};

/** Construit les tables à partir des lignes lues en base (résultat indépendant de l'ordre renvoyé) */
export const buildOptionGroupMapping = (rows: {
  groups?: GroupRow[] | null;
  links?: LinkRow[] | null;
  products?: ProductRow[] | null;
  menuGroups?: MenuGroupRow[] | null;
}): OptionGroupMapping => {
  const mapping = emptyOptionGroupMapping();
  const groups = [...(rows.groups || [])].filter((g) => g && g.id !== undefined && g.id !== null).sort(byId);

  groups.forEach((g) => {
    mapping.groups[String(g.id)] = {
      id: g.id,
      name: g.name || '',
      sort_kds: typeof g.sort_kds === 'number' ? g.sort_kds : 0,
      hide_if_solo: g.hide_if_solo === true,
      show_on_kds: g.show_on_kds !== false,
    };
  });

  // Produits assignés à un groupe (ex. les boissons d'un menu)
  groups.forEach((g) => {
    const meta = mapping.groups[String(g.id)];
    Object.keys(parseObject(g.product_overrides)).forEach((pId) => {
      const key = pId.trim();
      if (NUMERIC.test(key)) addGroup(mapping.products, key, meta);
    });
  });

  // Options rattachées à un groupe
  [...(rows.links || [])]
    .filter((l) => l && l.option_id !== null && l.group_id !== null)
    .sort((a, b) => Number(a.group_id) - Number(b.group_id))
    .forEach((l) => {
      const meta = mapping.groups[String(l.group_id)];
      if (meta) addGroup(mapping.options, String(l.option_id), meta);
    });

  // Groupes proposés par chaque menu : départage une option présente dans plusieurs groupes
  (rows.menuGroups || []).forEach((m) => {
    if (!m || m.product_id === null || m.option_group_id === null) return;
    const key = String(m.product_id);
    const gid = String(m.option_group_id);
    const list = mapping.menus[key] || (mapping.menus[key] = []);
    if (!list.includes(gid)) list.push(gid);
  });

  // Produit sans groupe explicite : groupe ciblant sa catégorie ou sa sous-catégorie
  (rows.products || []).forEach((p) => {
    const key = String(p.id);
    if (mapping.products[key]) return;
    const cat = p.category ? String(p.category).trim().toUpperCase() : '';
    const match = groups.find(
      (g) =>
        (cat && g.target_category_name && String(g.target_category_name).trim().toUpperCase() === cat) ||
        (p.subcategory_id !== undefined && p.subcategory_id !== null &&
          g.target_subcategory_id !== undefined && g.target_subcategory_id !== null &&
          String(g.target_subcategory_id) === String(p.subcategory_id))
    );
    if (match) addGroup(mapping.products, key, mapping.groups[String(match.id)]);
  });

  return mapping;
};

/**
 * Un seul groupe parmi plusieurs candidats :
 *  1. celui que propose le menu commandé (product_option_groups) ;
 *  2. à défaut, en cas de désaccord, un groupe AFFICHÉ en cuisine : on ne cache jamais par erreur ;
 *  3. puis le plus petit numéro, pour un résultat toujours identique.
 */
const pickGroup = (candidates: GroupMeta[] | undefined, menuGroupIds: string[] | undefined): GroupMeta | undefined => {
  if (!candidates || candidates.length === 0) return undefined;
  const sorted = [...candidates].sort(byId);
  const inMenu = menuGroupIds && menuGroupIds.length > 0 ? sorted.filter((g) => menuGroupIds.includes(String(g.id))) : [];
  const pool = inMenu.length > 0 ? inMenu : sorted;
  return pool.find((g) => g.show_on_kds !== false) || pool[0];
};

/**
 * Groupe d'une option de commande : groupe indiqué dans la commande, sinon produit (dyn_X),
 * sinon option. Ces trois numéros ne sont jamais croisés. `item` = la ligne commandée (le menu).
 */
export const findOptionGroup = (
  mapping: Partial<OptionGroupMapping> | null | undefined,
  opt: unknown,
  item?: unknown
): GroupMeta | undefined => {
  const ref = optionRef(opt);
  if (ref.groupId && mapping?.groups?.[ref.groupId]) return mapping.groups[ref.groupId];
  const menuId = itemProductId(item);
  const menuGroups = menuId ? mapping?.menus?.[menuId] : undefined;
  if (ref.productId) return pickGroup(mapping?.products?.[ref.productId], menuGroups);
  if (ref.optionId) return pickGroup(mapping?.options?.[ref.optionId], menuGroups);
  return undefined;
};

// ── Copie sur la tablette et garde-fou anti-panne ──
// Si la base ne répond pas (délai dépassé, réseau), le KDS garde ses derniers bons réglages :
// sans eux, toutes les boissons et sauces s'afficheraient en cuisine (incident Big Unk's, 5 déc. 2026).

/** Réglages lisibles depuis une copie enregistrée ; undefined si la copie est absente ou abîmée */
export const parseCachedMapping = (text: string | null | undefined): OptionGroupMapping | undefined => {
  if (!text) return undefined;
  try {
    const m = JSON.parse(text);
    const isTable = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);
    if (!isTable(m) || !isTable(m.groups) || !isTable(m.options) || !isTable(m.products) || !isTable(m.menus)) return undefined;
    if (Object.keys(m.groups).length === 0) return undefined;
    return m as OptionGroupMapping;
  } catch {
    return undefined;
  }
};

/**
 * Faut-il remplacer les réglages en place par ceux qui viennent d'arriver ?
 * Non si la base a renvoyé une liste de groupes vide alors qu'on en avait : c'est une panne, pas un vrai changement.
 */
export const shouldReplaceMapping = (current: Partial<OptionGroupMapping> | null | undefined, next: OptionGroupMapping): boolean => {
  const had = Object.keys(current?.groups || {}).length;
  const has = Object.keys(next.groups || {}).length;
  return has > 0 || had === 0;
};

/**
 * Noms de groupes à cacher quand une option n'a pas pu être rattachée à un groupe précis.
 * Un nom porté à la fois par un groupe caché et un groupe affiché n'est jamais caché :
 * on ne fait pas disparaître un produit de la cuisine sur une simple ressemblance de nom.
 */
export const hiddenGroupNames = (groups: { name?: string | null; show_on_kds?: boolean | null }[] | null | undefined): string[] => {
  const hidden = new Set<string>();
  const shown = new Set<string>();
  (groups || []).forEach((g) => {
    const name = String(g?.name || '').toLowerCase().trim();
    if (!name) return;
    (g.show_on_kds === false ? hidden : shown).add(name);
  });
  return [...hidden].filter((n) => !shown.has(n));
};
