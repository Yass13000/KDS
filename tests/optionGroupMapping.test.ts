// Lancer : npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOptionGroupMapping,
  collectOptionRefs,
  findOptionGroup,
  optionRef,
  parseCachedMapping,
  shouldReplaceMapping,
  emptyOptionGroupMapping,
  hiddenGroupNames,
} from '../src/lib/optionGroupMapping.ts';

// Réplique des réglages réels de Big Unk's (décembre 2026)
const DRINKS = ['196', '197', '198', '200', '201', '202', '203', '204', '205', '206', '207', '208', '209', '211', '212', '214', '215', '240'];
const overrides = Object.fromEntries(DRINKS.map((id) => [id, {}]));
const groups = [
  { id: 17, name: 'CHOISIS TA BOISSON', show_on_kds: false, product_overrides: overrides },
  { id: 70, name: 'CHOISIS TA BOISSON ETUDIANT', show_on_kds: false, product_overrides: JSON.stringify(overrides) },
  { id: 16, name: 'CHOISIS TON ACCOMPAGNEMENT', show_on_kds: true, sort_kds: 1 },
  { id: 19, name: 'CHOISIS TA SAUCE', show_on_kds: false },
  { id: 39, name: 'CHOISIS TA SAVEUR POUR TENDERS', show_on_kds: true },
];
// Options dont le numéro est AUSSI celui d'une boisson (produit) : le piège de l'incident
const links = [
  { option_id: 163, group_id: 16 }, // Frites crunchy
  { option_id: 137, group_id: 19 }, // Comeback maison (sauce)
  { option_id: 196, group_id: 39 }, // Tenders BBQ        ≠ produit 196 Pepsi 33cl
  { option_id: 197, group_id: 39 }, // Tenders Original   ≠ produit 197 Pepsi Max
  { option_id: 198, group_id: 39 }, // Tenders Hot        ≠ produit 198 Pepsi Cherry
  { option_id: 200, group_id: 39 }, // Tenders Lemon Pep. ≠ produit 200 7 Up Mojito
];
const mapping = buildOptionGroupMapping({ groups, links });
const shown = (opt: unknown) => findOptionGroup(mapping, opt)?.show_on_kds !== false;

test('B131 : le 7 Up Mojito (produit 200) reste caché malgré l’option n° 200', () => {
  assert.equal(shown({ id: 'dyn_200', name: '7 Up Mojito 33cl' }), false);
  assert.equal(findOptionGroup(mapping, { id: 'dyn_200' })?.name, 'CHOISIS TA BOISSON');
});

test('les quatre boissons jumelles d’une saveur de tenders sont cachées', () => {
  for (const id of ['196', '197', '198', '200']) {
    assert.equal(shown({ id: `dyn_${id}` }), false, `produit ${id}`);
  }
});

test('toutes les boissons du groupe sont cachées', () => {
  for (const id of DRINKS) assert.equal(shown({ id: `dyn_${id}` }), false, `produit ${id}`);
});

test('les saveurs de tenders (options 196 à 200) restent affichées', () => {
  for (const id of ['196', '197', '198', '200']) {
    assert.equal(shown({ id }), true, `option ${id}`);
    assert.equal(findOptionGroup(mapping, { id })?.name, 'CHOISIS TA SAVEUR POUR TENDERS');
  }
});

test('un numéro de groupe n’est jamais lu comme une option ou un produit', () => {
  // Groupe 17 = boissons (caché) ; une option ou un produit n° 17 ne doit pas en hériter
  assert.equal(findOptionGroup(mapping, { id: '17' }), undefined);
  assert.equal(findOptionGroup(mapping, { id: 'dyn_17' }), undefined);
  assert.equal(findOptionGroup(mapping, { id: '19' }), undefined);
});

test('le groupe indiqué dans la commande est prioritaire', () => {
  assert.equal(findOptionGroup(mapping, { id: 'dyn_200', option_group_id: 16 })?.name, 'CHOISIS TON ACCOMPAGNEMENT');
  assert.equal(findOptionGroup(mapping, { id: '200', group_id: '17' })?.name, 'CHOISIS TA BOISSON');
});

test('groupe indiqué mais inconnu : on retombe sur l’option ou le produit', () => {
  assert.equal(findOptionGroup(mapping, { id: 'dyn_200', option_group_id: 9999 })?.name, 'CHOISIS TA BOISSON');
});

test('sauce et accompagnement suivent leur groupe', () => {
  assert.equal(shown({ id: '137' }), false);
  assert.equal(shown({ id: '163' }), true);
});

test('ingrédients retirés et formats inconnus : aucun groupe', () => {
  assert.equal(findOptionGroup(mapping, { id: 'sans_5', name: 'SANS Cornichons' }), undefined);
  assert.equal(findOptionGroup(mapping, { id: 'abc' }), undefined);
  assert.equal(findOptionGroup(mapping, {}), undefined);
  assert.equal(findOptionGroup(mapping, null), undefined);
  assert.equal(findOptionGroup({}, { id: 'dyn_200' }), undefined);
});

test('résultat identique quel que soit l’ordre renvoyé par la base', () => {
  const twin = [
    { id: 50, name: 'A', show_on_kds: true, product_overrides: { 1: {} } },
    { id: 40, name: 'B', show_on_kds: true, product_overrides: { 1: {} } },
  ];
  const m1 = buildOptionGroupMapping({ groups: twin });
  const m2 = buildOptionGroupMapping({ groups: [...twin].reverse() });
  assert.equal(findOptionGroup(m1, { id: 'dyn_1' })?.id, 40);
  assert.equal(findOptionGroup(m2, { id: 'dyn_1' })?.id, 40);
});

// Option servie dans deux groupes (ex. Big Unk's : frites du menu normal et du menu étudiant)
const shared = buildOptionGroupMapping({
  groups: [
    { id: 16, name: 'CHOISIS TON ACCOMPAGNEMENT', show_on_kds: true },
    { id: 69, name: 'CHOISIS TON ACCOMPAGNEMENT ÉTUDIANT', show_on_kds: true },
    { id: 17, name: 'CHOISIS TA BOISSON', show_on_kds: false, product_overrides: { 204: {} } },
    { id: 90, name: 'BOISSON EN PLUS', show_on_kds: true, product_overrides: { 204: {} } },
  ],
  links: [
    { option_id: 165, group_id: 69 },
    { option_id: 165, group_id: 16 },
  ],
  menuGroups: [
    { product_id: 172, option_group_id: 16 },
    { product_id: 172, option_group_id: 17 },
    { product_id: 500, option_group_id: 69 },
  ],
});

test('option dans plusieurs groupes : on prend celui du menu commandé', () => {
  assert.equal(findOptionGroup(shared, { id: '165' }, { product: { id: 172 } })?.id, 16);
  assert.equal(findOptionGroup(shared, { id: '165' }, { product: { id: '500' } })?.id, 69);
  assert.equal(findOptionGroup(shared, { id: '165' }, { product_id: 500 })?.id, 69);
});

test('boisson réclamée par un groupe caché et un groupe affiché : le menu décide', () => {
  assert.equal(findOptionGroup(shared, { id: 'dyn_204' }, { product: { id: 172 } })?.show_on_kds, false);
});

test('sans menu pour départager : on ne cache jamais par erreur', () => {
  assert.equal(findOptionGroup(shared, { id: 'dyn_204' })?.show_on_kds, true);
  assert.equal(findOptionGroup(shared, { id: 'dyn_204' }, { product: { id: 999 } })?.show_on_kds, true);
});

test('produit sans groupe : rattaché par sa catégorie ou sa sous-catégorie', () => {
  const m = buildOptionGroupMapping({
    groups: [
      { id: 1, name: 'BOISSONS', show_on_kds: false, target_category_name: 'Boissons' },
      { id: 2, name: 'DESSERTS', show_on_kds: true, target_subcategory_id: 7 },
    ],
    products: [
      { id: 300, category: ' boissons ' },
      { id: 301, subcategory_id: '7' },
      { id: 302, category: null, subcategory_id: null },
    ],
  });
  assert.equal(findOptionGroup(m, { id: 'dyn_300' })?.name, 'BOISSONS');
  assert.equal(findOptionGroup(m, { id: 'dyn_300' })?.show_on_kds, false);
  assert.equal(findOptionGroup(m, { id: 'dyn_301' })?.name, 'DESSERTS');
  assert.equal(findOptionGroup(m, { id: 'dyn_302' }), undefined);
  // la catégorie d'un produit ne déteint jamais sur l'option de même numéro
  assert.equal(findOptionGroup(m, { id: '300' }), undefined);
});

test('product_overrides abîmé : ignoré sans planter', () => {
  const m = buildOptionGroupMapping({ groups: [{ id: 1, name: 'X', product_overrides: '{pas du json' }, { id: 2, name: 'Y', product_overrides: ['5'] }] });
  assert.deepEqual(m.products, {});
});

test('optionRef distingue option, produit et groupe', () => {
  assert.deepEqual(optionRef({ id: 'dyn_200' }), { productId: '200' });
  assert.deepEqual(optionRef({ id: 200 }), { optionId: '200' });
  assert.deepEqual(optionRef({ id: '163', option_group_id: 16 }), { groupId: '16', optionId: '163' });
  assert.deepEqual(optionRef({ id: 'sans_5' }), {});
  assert.deepEqual(optionRef({ name: 'x', original_product_id: 12 }), { productId: '12' });
});

test('collectOptionRefs sépare les numéros à charger', () => {
  const refs = collectOptionRefs([
    {
      selectedSubOptions: [
        { id: '163' },
        { id: 'dyn_200' },
        { id: 'sans_5' },
        { id: 17, name: 'BOISSONS', options: [{ id: 'dyn_201' }], option_group_id: 17 },
      ],
      selections: { 39: [{ id: '196' }] },
    },
    null,
  ]);
  assert.deepEqual(refs.optionIds.sort(), ['163', '196']);
  assert.deepEqual(refs.productIds.sort(), ['200', '201']);
  assert.deepEqual(refs.groupIds.sort(), ['17', '39']);
});

test('collectOptionRefs relève les menus commandés', () => {
  const refs = collectOptionRefs([{ product: { id: 172 } }, { product_id: '171' }, { product: { id: 'x' } }]);
  assert.deepEqual(refs.menuIds.sort(), ['171', '172']);
});

// ── Panne de la base (incident Big Unk's du 5 déc. 2026 : réglages perdus, tout s'affichait) ──

test('panne : une réponse vide ne remplace jamais de bons réglages', () => {
  assert.equal(shouldReplaceMapping(mapping, emptyOptionGroupMapping()), false);
  assert.equal(shouldReplaceMapping(mapping, buildOptionGroupMapping({ groups: [] })), false);
  assert.equal(shouldReplaceMapping(mapping, buildOptionGroupMapping({ groups: null })), false);
});

test('panne : de vrais nouveaux réglages remplacent les anciens', () => {
  assert.equal(shouldReplaceMapping(mapping, buildOptionGroupMapping({ groups: [{ id: 1, name: 'X' }] })), true);
  assert.equal(shouldReplaceMapping({}, emptyOptionGroupMapping()), true);
  assert.equal(shouldReplaceMapping(undefined, mapping), true);
});

test('copie sur la tablette : relue telle quelle, les boissons et sauces restent cachées', () => {
  const copy = parseCachedMapping(JSON.stringify(mapping));
  assert.ok(copy);
  assert.equal(findOptionGroup(copy, { id: 'dyn_200' })?.show_on_kds, false);
  assert.equal(findOptionGroup(copy, { id: '137' })?.show_on_kds, false);
  assert.equal(findOptionGroup(copy, { id: '200' })?.show_on_kds, true);
});

test('copie absente, abîmée ou vide : ignorée', () => {
  assert.equal(parseCachedMapping(null), undefined);
  assert.equal(parseCachedMapping(''), undefined);
  assert.equal(parseCachedMapping('{pas du json'), undefined);
  assert.equal(parseCachedMapping('[]'), undefined);
  assert.equal(parseCachedMapping(JSON.stringify({ groups: {} })), undefined);
  assert.equal(parseCachedMapping(JSON.stringify(emptyOptionGroupMapping())), undefined);
});

test('noms de groupes cachés : un nom aussi porté par un groupe affiché n’est jamais caché', () => {
  const names = hiddenGroupNames([
    { name: 'ZZTEST SAUCES', show_on_kds: false },
    { name: 'zztest sauces ', show_on_kds: true },
    { name: 'CHOISIS TA BOISSON', show_on_kds: false },
    { name: 'CHOISIS TON ACCOMPAGNEMENT', show_on_kds: true },
    { name: '', show_on_kds: false },
    { name: null, show_on_kds: false },
  ]);
  assert.deepEqual(names, ['choisis ta boisson']);
  assert.deepEqual(hiddenGroupNames(null), []);
});
