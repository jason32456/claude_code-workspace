const row = (len, qty, label = '') => ({ len, qty, label });

export const EXAMPLES = {
  bookshelf: {
    unit: 'mm', cur: '€', kerf: '3.2', trim: '5', keep: '300',
    pieces: [row('1800', '2', 'Side'), row('762', '5', 'Shelf'), row('762', '1', 'Kick board'), row('740', '2', 'Back rail'), row('420', '4', 'Divider')],
    yard: [{ len: '2400', price: '14.90' }, { len: '3000', price: '17.50' }, { len: '3600', price: '22.80' }],
    shed: [{ len: '1250', qty: '1' }],
  },
  bed: {
    unit: 'in', cur: '$', kerf: '1/8', trim: '', keep: '12',
    pieces: [row('72', '6', 'Long side'), row('34 1/2', '6', 'Short side'), row('16', '4', 'Corner post'), row('24 3/4', '2', 'Cap brace')],
    yard: [{ len: "8'", price: '6.48' }, { len: "10'", price: '8.98' }, { len: "12'", price: '10.47' }],
    shed: [{ len: '40', qty: '1' }],
  },
  rolls: {
    unit: 'in', cur: '$', kerf: '', trim: '', keep: '',
    pieces: [row('45', '97'), row('36', '610'), row('31', '395'), row('14', '211')],
    yard: [{ len: '100', price: '' }],
    shed: [],
  },
};

export const EXAMPLE_NAMES = { bookshelf: 'Bookshelf, metric', bed: 'Raised garden bed, inches', rolls: 'Chvátal’s paper rolls' };
