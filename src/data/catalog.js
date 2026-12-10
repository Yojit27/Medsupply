/**
 * Static simulated catalog definitions for facilities, medicines,
 * demand profiles, and relative batch specifications.
 * @module data/catalog
 */

export const FACILITIES = [
  {
    id: 'fac-a',
    name: 'Facility A — Metro Central Clinic',
    shortName: 'Facility A',
    region: 'Urban Core',
    coords: { x: 24, y: 72 }
  },
  {
    id: 'fac-b',
    name: 'Facility B — Harbor Regional Hub',
    shortName: 'Facility B',
    region: 'Coastal Port',
    coords: { x: 76, y: 26 }
  },
  {
    id: 'fac-c',
    name: 'Facility C — Highland District Hospital',
    shortName: 'Facility C',
    region: 'Northern Ridge',
    coords: { x: 50, y: 52 }
  }
];

export const MEDICINES = [
  {
    id: 'med-x',
    name: 'Medicine X (Amoxicillin 500mg)',
    shortName: 'Medicine X',
    category: 'Antibiotic',
    unit: 'vials',
    supplierLeadTimeDays: 5,
    safetyDays: 7,
    targetCoverageDays: 14
  },
  {
    id: 'med-y',
    name: 'Insulin Glargine 100U',
    shortName: 'Insulin Glargine',
    category: 'Endocrine',
    unit: 'pens',
    supplierLeadTimeDays: 4,
    safetyDays: 7,
    targetCoverageDays: 14
  },
  {
    id: 'med-z',
    name: 'Epinephrine 1mg/mL',
    shortName: 'Epinephrine',
    category: 'Emergency',
    unit: 'ampoules',
    supplierLeadTimeDays: 4,
    safetyDays: 10,
    targetCoverageDays: 14
  },
  {
    id: 'med-4',
    name: 'Ceftriaxone 1g IV',
    shortName: 'Ceftriaxone',
    category: 'Antibiotic',
    unit: 'vials',
    supplierLeadTimeDays: 6,
    safetyDays: 7,
    targetCoverageDays: 14
  },
  {
    id: 'med-5',
    name: 'Oxytocin 10 IU',
    shortName: 'Oxytocin',
    category: 'Maternal',
    unit: 'ampoules',
    supplierLeadTimeDays: 5,
    safetyDays: 8,
    targetCoverageDays: 14
  },
  {
    id: 'med-6',
    name: 'Paracetamol IV 10mg/mL',
    shortName: 'Paracetamol IV',
    category: 'Analgesic',
    unit: 'bottles',
    supplierLeadTimeDays: 3,
    safetyDays: 6,
    targetCoverageDays: 14
  },
  {
    id: 'med-7',
    name: 'Salbutamol Nebulizer',
    shortName: 'Salbutamol',
    category: 'Respiratory',
    unit: 'vials',
    supplierLeadTimeDays: 4,
    safetyDays: 7,
    targetCoverageDays: 14
  },
  {
    id: 'med-8',
    name: 'Artemether-Lumefantrine',
    shortName: 'Artemether',
    category: 'Antimalarial',
    unit: 'packs',
    supplierLeadTimeDays: 7,
    safetyDays: 10,
    targetCoverageDays: 14
  }
];

export const DEMAND_PROFILES = {
  'fac-a': {
    'med-y': [4.2, 0.02, 0.6],
    'med-z': [1.8, 0.005, 0.3],
    'med-4': [3.0, 0.01, 0.5],
    'med-5': [2.2, 0.008, 0.35],
    'med-6': [6.5, 0.015, 0.9],
    'med-7': [3.4, 0.004, 0.5],
    'med-8': [2.0, 0.012, 0.4]
  },
  'fac-b': {
    'med-y': [3.5, 0.004, 0.5],
    'med-z': [2.4, 0.002, 0.4],
    'med-4': [2.8, -0.005, 0.4],
    'med-5': [1.6, 0.0, 0.25],
    'med-6': [5.0, 0.005, 0.7],
    'med-7': [2.5, -0.004, 0.4],
    'med-8': [1.8, 0.002, 0.3]
  },
  'fac-c': {
    'med-x': [2.1, 0.005, 0.35],
    'med-y': [3.2, 0.015, 0.5],
    'med-z': [1.4, 0.004, 0.25],
    'med-4': [2.6, 0.01, 0.4],
    'med-5': [2.0, 0.01, 0.3],
    'med-6': [4.8, 0.01, 0.6],
    'med-7': [4.0, 0.018, 0.6],
    'med-8': [3.0, 0.015, 0.5]
  }
};
