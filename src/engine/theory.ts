import type { ErlangC, Theory } from './types';

/**
 * Erlang C for M/M/c. Computes Erlang B by the stable recursion
 * B(0) = 1, B(k) = A·B(k-1) / (k + A·B(k-1)), then converts B to C, so there is no factorial overflow.
 */
export const erlangC: ErlangC = ({ arrivalsPerHour, agents, slaMinutes, meanServiceMinutes }): Theory => {
  const lambda = arrivalsPerHour / 60; // per minute
  const mu = 1 / meanServiceMinutes; // per minute, per agent
  const c = agents;
  const offered = lambda / mu; // A, in Erlangs
  const utilization = c > 0 ? offered / c : Infinity;

  if (!(utilization < 1)) {
    return { utilization, probWait: NaN, meanWait: Infinity, slaBreachProb: 1, stable: false };
  }

  let b = 1;
  for (let k = 1; k <= c; k++) b = (offered * b) / (k + offered * b);
  const probWait = (c * b) / (c - offered * (1 - b));

  const drain = c * mu - lambda; // rate at which the queue empties
  return {
    utilization,
    probWait,
    meanWait: probWait / drain,
    slaBreachProb: probWait * Math.exp(-drain * slaMinutes),
    stable: true,
  };
};
