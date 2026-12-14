import type { StockItemInput } from '@friday/contracts';
import { api } from './api';
import { devToken, setToken } from './session';

/**
 * Sample businesses for trying Friday quickly. All of it is synthetic: made-up businesses,
 * people, suppliers and numbers (see DATA.md). Supplier addresses use the reserved .example
 * domain, and with no SMTP server set up the mail goes to an Ethereal test mailbox anyway.
 * Friday itself knows none of this: it only learns it from these answers and the stock list.
 */
export interface Sample {
  readonly id: string;
  readonly label: string;
  readonly owner: string;
  readonly business: string;
  readonly answers: readonly (readonly [questionId: string, value: unknown])[];
  readonly stock: readonly StockItemInput[];
}

export const SAMPLES: readonly Sample[] = [
  {
    id: 'cafe',
    label: 'Bagel café',
    owner: 'Lina',
    business: 'Sesame Corner Café',
    answers: [
      ['boss.humor', 'light'],
      ['boss.name', 'Lina'],
      ['boss.language', 'en'],
      [
        'boss.business',
        'A small bagel café in Amman: fresh bagels, cream cheese spreads and coffee.',
      ],
      ['tour.city', 'Amman'],
      ['tour.products', 'Bagels, cream cheese spreads, coffee and fresh juice'],
    ],
    stock: [
      {
        name: 'Cream cheese (2 kg tub)',
        unit: 'tub',
        onHand: 3,
        reorderPoint: 6,
        targetLevel: 14,
        supplier: 'Levant Dairy',
        supplierEmail: 'orders@levant-dairy.example',
        unitCost: 9.5,
        deliveryDays: 1,
        notes: 'Perishable: about 10 days once delivered.',
      },
      {
        name: 'Bagel dough (5 kg)',
        unit: 'bag',
        onHand: 9,
        reorderPoint: 5,
        targetLevel: 12,
        supplier: 'North Mills',
        supplierEmail: 'sales@north-mills.example',
        unitCost: 6.25,
        deliveryDays: 2,
      },
      {
        name: 'Coffee beans (1 kg)',
        unit: 'bag',
        onHand: 2,
        reorderPoint: 4,
        targetLevel: 10,
        supplier: 'Highland Roasters',
        supplierEmail: 'wholesale@highland-roasters.example',
        unitCost: 14,
        deliveryDays: 3,
      },
      {
        name: 'Takeaway cups (box of 500)',
        unit: 'box',
        onHand: 4,
        reorderPoint: 2,
        targetLevel: 6,
        supplier: 'PackRight',
        supplierEmail: 'orders@packright.example',
        unitCost: 22,
        deliveryDays: 2,
      },
    ],
  },
  {
    id: 'florist',
    label: 'Flower shop',
    owner: 'Rana',
    business: 'Bloom Studio',
    answers: [
      ['boss.humor', 'light'],
      ['boss.name', 'Rana'],
      ['boss.language', 'en'],
      ['boss.business', 'A flower shop in Irbid: bouquets, potted plants and event decoration.'],
      ['tour.city', 'Irbid'],
      ['tour.products', 'Bouquets, potted plants, wedding and event flowers'],
    ],
    stock: [
      {
        name: 'Red roses (bunch of 20)',
        unit: 'bunch',
        onHand: 6,
        reorderPoint: 10,
        targetLevel: 30,
        supplier: 'Petal Wholesale',
        supplierEmail: 'orders@petal-wholesale.example',
        unitCost: 9.5,
        deliveryDays: 1,
        notes: 'Fresh cut: sells out before weekends.',
      },
      {
        name: 'Eucalyptus (bunch)',
        unit: 'bunch',
        onHand: 12,
        reorderPoint: 5,
        targetLevel: 15,
        supplier: 'Petal Wholesale',
        supplierEmail: 'orders@petal-wholesale.example',
        unitCost: 3,
        deliveryDays: 1,
      },
      {
        name: 'Kraft wrapping paper (roll)',
        unit: 'roll',
        onHand: 1,
        reorderPoint: 2,
        targetLevel: 6,
        supplier: 'PackRight',
        supplierEmail: 'orders@packright.example',
        unitCost: 4.75,
        deliveryDays: 2,
      },
    ],
  },
  {
    id: 'repair',
    label: 'Phone repair shop',
    owner: 'Omar',
    business: 'Fix It Zarqa',
    answers: [
      ['boss.humor', 'off'],
      ['boss.name', 'Omar'],
      ['boss.language', 'en'],
      [
        'boss.business',
        'A phone and laptop repair shop in Zarqa: screens, batteries and accessories.',
      ],
      ['tour.city', 'Zarqa'],
      ['tour.products', 'Screen and battery replacements, chargers, cases'],
    ],
    stock: [
      {
        name: 'iPhone 13 screen',
        unit: 'piece',
        onHand: 1,
        reorderPoint: 3,
        targetLevel: 8,
        supplier: 'Gulf Parts',
        supplierEmail: 'sales@gulf-parts.example',
        unitCost: 38,
        deliveryDays: 4,
      },
      {
        name: 'USB-C charger 20W',
        unit: 'piece',
        onHand: 14,
        reorderPoint: 6,
        targetLevel: 20,
        supplier: 'Gulf Parts',
        supplierEmail: 'sales@gulf-parts.example',
        unitCost: 3.2,
        deliveryDays: 4,
      },
      {
        name: 'Screen protector (pack of 10)',
        unit: 'pack',
        onHand: 2,
        reorderPoint: 3,
        targetLevel: 10,
        supplier: 'Amman Accessories',
        supplierEmail: 'orders@amman-accessories.example',
        unitCost: 5,
        deliveryDays: 1,
      },
    ],
  },
];

/** Signs in as a fresh copy of the sample business and fills in its answers and stock list. */
export async function openSample(sample: Sample): Promise<void> {
  const suffix = Date.now().toString(36);
  setToken(
    devToken(`${sample.id}-${suffix}`, sample.owner).replace(/:[^:]*$/, `:${sample.business}`),
  );
  await api.me();
  for (const [questionId, value] of sample.answers) await api.answer(questionId, value);
  await api.saveItems([...sample.stock]);
}
