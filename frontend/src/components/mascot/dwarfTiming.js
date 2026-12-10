/**
 * Wspólne stałe czasowe animacji. Trzymane osobno, żeby komponenty, które
 * potrzebują tylko długości cyklu, nie importowały całej biblioteki klipów
 * (~66 KB) do głównego bundla.
 */
export const STAGE_WALK_DURATION = 0.96;
