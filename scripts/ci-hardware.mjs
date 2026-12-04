// Hardware evidence only: never log the machine name, account, environment, paths or network.
import { arch, availableParallelism, cpus, platform } from 'node:os';

const processors = cpus();
console.log(
  `CI hardware ${JSON.stringify({
    platform: platform(),
    arch: arch(),
    model: processors[0]?.model ?? 'not reported',
    logicalProcessors: processors.length,
    availableProcessors: availableParallelism(),
  })}`,
);
