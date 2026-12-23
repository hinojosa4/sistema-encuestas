import { fisherFreemanHaltonMonteCarlo } from '../lib/statistics';

self.onmessage = (event: MessageEvent<{ matrix: number[][]; simulations: number; seed: number }>) => {
    const { matrix, simulations, seed } = event.data;
    self.postMessage(fisherFreemanHaltonMonteCarlo(matrix, simulations, seed));
};
