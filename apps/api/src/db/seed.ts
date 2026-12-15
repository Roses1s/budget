import { type AppDb } from './index.js';
import { categories } from './schema.js';

interface DefaultCategorySeed {
  id: string;
  name: string;
  type: 'expense' | 'income';
  icon: string;
  color: string;
  sortOrder: number;
}

export const DEFAULT_CATEGORIES: DefaultCategorySeed[] = [
  // Расходы (базовый набор РФ)
  {
    id: 'cat_exp_groceries',
    name: 'Продукты',
    type: 'expense',
    icon: 'ShoppingCart',
    color: '#16a34a',
    sortOrder: 10,
  },
  {
    id: 'cat_exp_home',
    name: 'Дом и ЖКХ',
    type: 'expense',
    icon: 'Home',
    color: '#2563eb',
    sortOrder: 20,
  },
  {
    id: 'cat_exp_transport',
    name: 'Транспорт',
    type: 'expense',
    icon: 'Car',
    color: '#0284c7',
    sortOrder: 30,
  },
  {
    id: 'cat_exp_cafe',
    name: 'Кафе и рестораны',
    type: 'expense',
    icon: 'Utensils',
    color: '#ea580c',
    sortOrder: 40,
  },
  {
    id: 'cat_exp_health',
    name: 'Здоровье',
    type: 'expense',
    icon: 'HeartPulse',
    color: '#dc2626',
    sortOrder: 50,
  },
  {
    id: 'cat_exp_gifts',
    name: 'Подарки',
    type: 'expense',
    icon: 'Gift',
    color: '#db2777',
    sortOrder: 60,
  },
  {
    id: 'cat_exp_fun',
    name: 'Развлечения',
    type: 'expense',
    icon: 'Film',
    color: '#7c3aed',
    sortOrder: 70,
  },
  {
    id: 'cat_exp_clothes',
    name: 'Одежда и обувь',
    type: 'expense',
    icon: 'Shirt',
    color: '#4f46e5',
    sortOrder: 80,
  },
  {
    id: 'cat_exp_telecom',
    name: 'Связь и подписки',
    type: 'expense',
    icon: 'Smartphone',
    color: '#0d9488',
    sortOrder: 90,
  },
  {
    id: 'cat_exp_travel',
    name: 'Путешествия',
    type: 'expense',
    icon: 'Plane',
    color: '#0891b2',
    sortOrder: 100,
  },
  {
    id: 'cat_exp_other',
    name: 'Прочее',
    type: 'expense',
    icon: 'MoreHorizontal',
    color: '#64748b',
    sortOrder: 110,
  },

  // Доходы
  {
    id: 'cat_inc_salary',
    name: 'Зарплата',
    type: 'income',
    icon: 'Briefcase',
    color: '#15803d',
    sortOrder: 10,
  },
  {
    id: 'cat_inc_side',
    name: 'Подработка',
    type: 'income',
    icon: 'Coins',
    color: '#0d9488',
    sortOrder: 20,
  },
  {
    id: 'cat_inc_cashback',
    name: 'Кэшбэк и проценты',
    type: 'income',
    icon: 'Percent',
    color: '#2563eb',
    sortOrder: 30,
  },
  {
    id: 'cat_inc_gifts',
    name: 'Подарки',
    type: 'income',
    icon: 'Gift',
    color: '#db2777',
    sortOrder: 40,
  },
  {
    id: 'cat_inc_other',
    name: 'Прочий доход',
    type: 'income',
    icon: 'PlusCircle',
    color: '#64748b',
    sortOrder: 50,
  },
];

export function seedDefaultCategories(db: AppDb): void {
  const now = Date.now();
  for (const item of DEFAULT_CATEGORIES) {
    db.insert(categories)
      .values({
        ...item,
        isSystem: true,
        isArchived: false,
        createdAt: now,
      })
      .onConflictDoNothing({ target: categories.id })
      .run();
  }
}
