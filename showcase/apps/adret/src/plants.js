// Hours of direct sun a day, from common seed-packet and extension-service
// guidance. `max` marks the plants that scorch or sulk in full sun.
export const PLANTS = [
  { name: 'Tomatoes', need: 8 },
  { name: 'Peppers', need: 8 },
  { name: 'Aubergines', need: 8 },
  { name: 'Sweetcorn', need: 8 },
  { name: 'Melons', need: 8 },
  { name: 'Courgettes', need: 6 },
  { name: 'Cucumbers', need: 6 },
  { name: 'Runner beans', need: 6 },
  { name: 'Strawberries', need: 6 },
  { name: 'Potatoes', need: 6 },
  { name: 'Onions', need: 6 },
  { name: 'Basil', need: 6 },
  { name: 'Rosemary', need: 6 },
  { name: 'Lavender', need: 6 },
  { name: 'Sunflowers', need: 6 },
  { name: 'Roses', need: 6 },
  { name: 'Broccoli', need: 5 },
  { name: 'Peas', need: 4 },
  { name: 'Carrots', need: 4 },
  { name: 'Beetroot', need: 4 },
  { name: 'Radishes', need: 4 },
  { name: 'Kale', need: 4 },
  { name: 'Chives', need: 4 },
  { name: 'Coriander', need: 4 },
  { name: 'Lettuce', need: 3 },
  { name: 'Spinach', need: 3 },
  { name: 'Chard', need: 3 },
  { name: 'Parsley', need: 3 },
  { name: 'Mint', need: 3 },
  { name: 'Foxgloves', need: 2, max: 6 },
  { name: 'Hostas', need: 1, max: 5 },
  { name: 'Ferns', need: 0, max: 4 },
  { name: 'Hellebores', need: 1, max: 5 },
  { name: 'Wild garlic', need: 0, max: 4 },
];

export const suits = (p, h) => h >= p.need && h <= (p.max ?? 24);

export function category(h) {
  if (h >= 6) return { key: 'full', label: 'Full sun', note: '6 h or more' };
  if (h >= 4) return { key: 'part-sun', label: 'Part sun', note: '4 to 6 h' };
  if (h >= 2) return { key: 'part-shade', label: 'Part shade', note: '2 to 4 h' };
  return { key: 'shade', label: 'Shade', note: 'under 2 h' };
}
