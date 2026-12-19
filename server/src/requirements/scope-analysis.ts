import type { EndpointEvidence } from '../api-imports/api-imports.service';
import { moduleForPath } from '../common/application-modules';
import { ApplicationModule } from '../database/entities/requirement.enums';
import type { PageEvidence } from '../discovery/discovery.service';
import {
  findImpliedModules,
  findSuggestions,
  type RequestedScope,
} from './scope-rules';

const MAX_EXAMPLES = 10;

export interface Inventory {
  pages: PageEvidence[];
  endpoints: EndpointEvidence[];
}

export interface ModuleEvidence {
  module: ApplicationModule;
  /** An assumption has no discovered page or endpoint behind it. */
  basis: 'DISCOVERED' | 'ASSUMPTION';
  pageCount: number;
  endpointCount: number;
  /** The first few of each. */
  pages: Pick<PageEvidence, 'id' | 'path' | 'title'>[];
  endpoints: Pick<EndpointEvidence, 'id' | 'method' | 'path'>[];
}

export interface ScopedModule extends ModuleEvidence {
  /** Suggested modules are not in scope until the developer adds them. */
  decision: 'SELECTED' | 'SUGGESTED' | 'DECLINED';
  reason: string;
}

export interface ScopeAnalysis {
  modules: ScopedModule[];
  /** Things only the developer can answer. */
  questions: string[];
}

/** Every known module, with what was found for it. */
export function groupEvidence({
  pages,
  endpoints,
}: Inventory): ModuleEvidence[] {
  return Object.values(ApplicationModule).map((module) => {
    const ownPages = pages.filter((page) => page.moduleCandidate === module);
    const ownEndpoints = endpoints.filter(
      ({ path, summary }) => moduleForPath(path, summary) === module,
    );
    return {
      module,
      basis:
        ownPages.length + ownEndpoints.length > 0 ? 'DISCOVERED' : 'ASSUMPTION',
      pageCount: ownPages.length,
      endpointCount: ownEndpoints.length,
      pages: ownPages
        .slice(0, MAX_EXAMPLES)
        .map(({ id, path, title }) => ({ id, path, title })),
      endpoints: ownEndpoints
        .slice(0, MAX_EXAMPLES)
        .map(({ id, method, path }) => ({ id, method, path })),
    };
  });
}

/** Compares what the developer asked for with what is known to exist. */
export function analyseScope(
  scope: RequestedScope,
  inventory: Inventory,
): ScopeAnalysis {
  const implied = findImpliedModules(scope.description);
  const suggested = new Set(findSuggestions(scope).map(({ module }) => module));

  const modules = groupEvidence(inventory).flatMap(
    (evidence): ScopedModule[] => {
      const { module } = evidence;
      const decision = scope.modules.includes(module)
        ? 'SELECTED'
        : scope.declinedModules.includes(module)
          ? 'DECLINED'
          : suggested.has(module)
            ? 'SUGGESTED'
            : null;
      if (!decision) return [];
      const phrases = implied.find((item) => item.module === module)?.phrases;
      const reason = phrases
        ? `Your text mentions ${phrases.map((p) => `"${p}"`).join(', ')}.`
        : 'You chose this. Your text does not mention it.';
      return [{ ...evidence, decision, reason }];
    },
  );

  const questions = modules
    .filter(
      ({ basis, decision }) =>
        basis === 'ASSUMPTION' && decision !== 'DECLINED',
    )
    .map(
      ({ module }) =>
        `Does this application have ${module}? No discovered page or imported endpoint matches it.`,
    );
  if (implied.length === 0) {
    questions.push(
      'Which modules does this text cover? It matches none of the known ones.',
    );
  }
  return { modules, questions };
}
