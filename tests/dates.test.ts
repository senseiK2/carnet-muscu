import { describe, expect, it } from 'vitest';
import { ajouterJours, dateLocale, debutSemaine, ecartJours, formatChrono } from '../src/lib/dates';

describe('Dates locales', () => {
  it('dateLocale utilise l’heure locale, pas UTC', () => {
    const d = new Date(2025, 0, 1, 0, 30); // 00 h 30 locale
    expect(dateLocale(d)).toBe('2025-01-01');
  });
  it('semaine du lundi au dimanche', () => {
    expect(debutSemaine('2025-03-03')).toBe('2025-03-03'); // lundi
    expect(debutSemaine('2025-03-09')).toBe('2025-03-03'); // dimanche
    expect(debutSemaine('2025-03-10')).toBe('2025-03-10');
    expect(debutSemaine('2025-01-01')).toBe('2024-12-30'); // à cheval sur deux années
  });
  it('ajoute des jours à travers les changements d’heure', () => {
    expect(ajouterJours('2025-03-29', 2)).toBe('2025-03-31');
    expect(ajouterJours('2025-10-25', 2)).toBe('2025-10-27');
    expect(ecartJours('2025-03-29', '2025-03-31')).toBe(2);
  });
  it('formate un chrono', () => {
    expect(formatChrono(150)).toBe('2:30');
    expect(formatChrono(9.2)).toBe('0:10');
  });
});
