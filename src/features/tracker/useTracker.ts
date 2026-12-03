import { useReducer } from 'react'
import { createTracker, reduce, type TrackerEvent, type TrackerState } from '../../domain/counters'

/** Branche le moteur pur (domaine) sur React : le composant ne contient aucune règle de tricot. */
export function useTracker(initial: { totalRows: number; totalStitches: number }) {
  return useReducer((state: TrackerState, event: TrackerEvent) => reduce(state, event).state, initial, createTracker)
}
