export type ProcessStep = {
  id: string;
  name: string;
  workMinutes: number;
  waitMinutes: number;
};

export type BusinessProcess = {
  id: string;
  name: string;
  description: string;
  steps: ProcessStep[];
  isDemo: boolean;
  createdAt: string;
};
