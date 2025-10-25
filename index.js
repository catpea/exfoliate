import * as acorn from 'acorn';
import { generate } from 'astring';
import * as prettier from 'prettier';

/**
 * Scope tracker for managing variable bindings and detecting conflicts
 */
class ScopeTracker {
  constructor() {
    this.scopes = [new Set()]; // Stack of scope sets
    this.usedNames = new Set(); // All names used across all scopes
  }

  enterScope() {
    this.scopes.push(new Set());
  }

  exitScope() {
    this.scopes.pop();
  }

  addBinding(name) {
    this.scopes[this.scopes.length - 1].add(name);
    this.usedNames.add(name);
  }

  hasConflict(name) {
    return this.scopes.some((scope) => scope.has(name));
  }

  generateUniqueName(base) {
    let i = 1;
    let candidate = `${base}$${i}`;
    while (this.usedNames.has(candidate)) {
      i++;
      candidate = `${base}$${i}`;
    }
    this.usedNames.add(candidate);
    return candidate;
  }

  clone() {
    const cloned = new ScopeTracker();
    cloned.scopes = this.scopes.map((s) => new Set(s));
    cloned.usedNames = new Set(this.usedNames);
    return cloned;
  }
}

/**
 * Call graph analyzer - tracks which functions/methods call which
 */
class CallGraphAnalyzer {
  constructor(ast) {
    this.ast = ast;
    this.functions = new Map(); // name -> {node, calls: Set, callCount: number}
    this.callSites = new Map(); // caller name -> [call sites]
  }

  analyze() {
    // First pass: collect all function/method definitions
    this.collectDefinitions(this.ast);

    // Second pass: analyze calls
    this.analyzeCalls();

    return {
      functions: this.functions,
      callSites: this.callSites,
    };
  }

  collectDefinitions(node, context = { className: null, isMethod: false }) {
    if (!node || typeof node !== 'object') return;

    if (node.type === 'ClassDeclaration') {
      const className = node.id.name;
      // Process class body
      if (node.body && node.body.body) {
        for (const member of node.body.body) {
          if (member.type === 'MethodDefinition') {
            const methodName = member.key.name;
            const fullName = `${className}.${methodName}`;
            this.functions.set(fullName, {
              node: member,
              calls: new Set(),
              callCount: 0,
              params: member.value.params,
              body: member.value.body,
              isMethod: true,
              className,
              methodName,
            });
          }
        }
      }
    } else if (node.type === 'FunctionDeclaration') {
      const funcName = node.id.name;
      this.functions.set(funcName, {
        node,
        calls: new Set(),
        callCount: 0,
        params: node.params,
        body: node.body,
        isMethod: false,
        funcName,
      });
    }

    // Recurse
    for (const key in node) {
      if (key === 'loc' || key === 'range') continue;
      const child = node[key];
      if (Array.isArray(child)) {
        child.forEach((c) => this.collectDefinitions(c, context));
      } else if (child && typeof child === 'object') {
        this.collectDefinitions(child, context);
      }
    }
  }

  analyzeCalls() {
    // For each function, analyze what it calls
    for (const [name, func] of this.functions) {
      const calls = new Set();
      this.findCalls(func.body, func.className, calls);
      func.calls = calls;

      // Store call sites
      this.callSites.set(name, []);
    }

    // Count how many times each function is called
    for (const [callerName, func] of this.functions) {
      for (const calleeName of func.calls) {
        if (this.functions.has(calleeName)) {
          this.functions.get(calleeName).callCount++;

          // Record call site
          const callSitesInCaller = [];
          this.findCallNodes(func.body, func.className, calleeName, callSitesInCaller);
          this.callSites.get(calleeName).push({
            caller: callerName,
            nodes: callSitesInCaller,
          });
        }
      }
    }
  }

  findCalls(node, className, calls) {
    if (!node || typeof node !== 'object') return;

    if (node.type === 'CallExpression') {
      // Handle this.method() calls
      if (
        node.callee.type === 'MemberExpression' &&
        node.callee.object.type === 'ThisExpression' &&
        node.callee.property.type === 'Identifier'
      ) {
        const methodName = node.callee.property.name;
        const fullName = `${className}.${methodName}`;
        calls.add(fullName);
      }
      // Handle direct function calls
      else if (node.callee.type === 'Identifier') {
        calls.add(node.callee.name);
      }
    }

    // Recurse
    for (const key in node) {
      if (key === 'loc' || key === 'range') continue;
      const child = node[key];
      if (Array.isArray(child)) {
        child.forEach((c) => this.findCalls(c, className, calls));
      } else if (child && typeof child === 'object') {
        this.findCalls(child, className, calls);
      }
    }
  }

  findCallNodes(node, className, targetName, results) {
    if (!node || typeof node !== 'object') return;

    if (node.type === 'CallExpression') {
      let isMatch = false;

      // Handle this.method() calls
      if (
        node.callee.type === 'MemberExpression' &&
        node.callee.object.type === 'ThisExpression' &&
        node.callee.property.type === 'Identifier'
      ) {
        const methodName = node.callee.property.name;
        const fullName = `${className}.${methodName}`;
        if (fullName === targetName) {
          isMatch = true;
        }
      }
      // Handle direct function calls
      else if (node.callee.type === 'Identifier' && node.callee.name === targetName) {
        isMatch = true;
      }

      if (isMatch) {
        results.push(node);
      }
    }

    // Recurse
    for (const key in node) {
      if (key === 'loc' || key === 'range') continue;
      const child = node[key];
      if (Array.isArray(child)) {
        child.forEach((c) => this.findCallNodes(c, className, targetName, results));
      } else if (child && typeof child === 'object') {
        this.findCallNodes(child, className, targetName, results);
      }
    }
  }
}

/**
 * AST cloner - deep clone AST nodes
 */
function cloneNode(node) {
  if (!node || typeof node !== 'object') return node;
  if (Array.isArray(node)) return node.map(cloneNode);

  const cloned = {};
  for (const key in node) {
    if (key === 'loc' || key === 'range') continue; // Skip location info
    cloned[key] = cloneNode(node[key]);
  }
  return cloned;
}

/**
 * Simple variable renamer - renames all variables that would conflict
 */
class SimpleVariableRenamer {
  constructor(scopeTracker) {
    this.scopeTracker = scopeTracker;
    this.renameMap = new Map(); // old name -> new name
    this.paramRenames = new Map(); // track parameter renames specifically
  }

  getRenamedParam(paramName) {
    return this.paramRenames.get(paramName);
  }

  renameInNode(node, scopeStack = []) {
    if (!node || typeof node !== 'object') return node;

    // Handle variable declarations - check init BEFORE renaming the declarator
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier') {
      // First, recurse into the init with current rename map
      if (node.init) {
        this.renameInNode(node.init, scopeStack);
      }

      // Now handle the declaration
      const oldName = node.id.name;
      if (this.scopeTracker.hasConflict(oldName)) {
        const newName = this.scopeTracker.generateUniqueName(oldName);
        // Add to scope stack
        scopeStack.push({ oldName, newName });
        this.scopeTracker.addBinding(newName);
        node.id.name = newName;
      } else {
        this.scopeTracker.addBinding(oldName);
      }

      return node;
    }

    // Handle identifiers - rename based on scope stack
    if (node.type === 'Identifier') {
      // Check scope stack from most recent to oldest
      for (let i = scopeStack.length - 1; i >= 0; i--) {
        if (scopeStack[i].oldName === node.name) {
          node.name = scopeStack[i].newName;
          return node;
        }
      }
      return node;
    }

    // Handle function parameters
    if (node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') {
      const newScopeStack = [...scopeStack];

      if (node.params) {
        for (const param of node.params) {
          if (param.type === 'Identifier') {
            const oldName = param.name;
            if (this.scopeTracker.hasConflict(oldName)) {
              const newName = this.scopeTracker.generateUniqueName(oldName);
              newScopeStack.push({ oldName, newName });
              this.paramRenames.set(oldName, newName);
              this.scopeTracker.addBinding(newName);
              param.name = newName;
            } else {
              this.scopeTracker.addBinding(oldName);
            }
          }
        }
      }

      if (node.body) {
        this.renameInNode(node.body, newScopeStack);
      }
      return node;
    }

    // For block statements and other nodes, recurse with current scope
    for (const key in node) {
      if (key === 'loc' || key === 'range') continue;
      const child = node[key];
      if (Array.isArray(child)) {
        child.forEach((c) => this.renameInNode(c, scopeStack));
      } else if (child && typeof child === 'object') {
        this.renameInNode(child, scopeStack);
      }
    }

    return node;
  }
}

/**
 * Old variable renamer - renames variables to avoid conflicts
 * Uses a two-pass approach: first collect what needs renaming, then rename
 */
class VariableRenamer {
  constructor(scopeTracker) {
    this.scopeTracker = scopeTracker;
    this.renameMap = new Map(); // old name -> new name
    this.bindingNodes = new Map(); // nodes that create bindings
  }

  renameInNode(node) {
    if (!node || typeof node !== 'object') return node;

    // First pass: identify declarations that need renaming
    this.identifyDeclarations(node);

    // Second pass: apply renames
    this.applyRenames(node);

    return node;
  }

  identifyDeclarations(node, scopeChain = []) {
    if (!node || typeof node !== 'object') return;

    // Handle variable declarations
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier') {
      const oldName = node.id.name;

      // Process the init expression first (before adding this binding)
      if (node.init) {
        this.identifyDeclarations(node.init, scopeChain);
      }

      // Now check if we need to rename this declaration
      if (this.scopeTracker.hasConflict(oldName)) {
        const newName = this.scopeTracker.generateUniqueName(oldName);
        this.renameMap.set(oldName, newName);
        this.bindingNodes.set(node, { oldName, newName, scopeChain: [...scopeChain] });
        this.scopeTracker.addBinding(newName);
      } else {
        this.scopeTracker.addBinding(oldName);
        this.bindingNodes.set(node, { oldName, newName: oldName, scopeChain: [...scopeChain] });
      }

      // Don't recurse into init - we already did it
      return;
    }

    // Handle function declarations/expressions (create new scope)
    if (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') {
      const newScopeChain = [...scopeChain, node];

      if (node.params) {
        for (const param of node.params) {
          if (param.type === 'Identifier') {
            const oldName = param.name;
            if (this.scopeTracker.hasConflict(oldName)) {
              const newName = this.scopeTracker.generateUniqueName(oldName);
              this.renameMap.set(oldName, newName);
              this.scopeTracker.addBinding(newName);
            } else {
              this.scopeTracker.addBinding(oldName);
            }
          }
        }
      }

      if (node.body) {
        this.identifyDeclarations(node.body, newScopeChain);
      }
      return;
    }

    // Block statements create new scopes
    if (node.type === 'BlockStatement') {
      const newScopeChain = [...scopeChain, node];
      if (node.body) {
        for (const stmt of node.body) {
          this.identifyDeclarations(stmt, newScopeChain);
        }
      }
      return;
    }

    // Recurse for other node types
    for (const key in node) {
      if (key === 'loc' || key === 'range') continue;
      const child = node[key];
      if (Array.isArray(child)) {
        child.forEach((c) => this.identifyDeclarations(c, scopeChain));
      } else if (child && typeof child === 'object') {
        this.identifyDeclarations(child, scopeChain);
      }
    }
  }

  applyRenames(node, currentBindings = new Set()) {
    if (!node || typeof node !== 'object') return;

    // If this is a binding node, update the current bindings
    if (this.bindingNodes.has(node)) {
      const { oldName, newName } = this.bindingNodes.get(node);
      node.id.name = newName;

      // Add to current bindings for this scope
      const newBindings = new Set(currentBindings);
      if (oldName !== newName) {
        newBindings.add(oldName + '->' + newName);
      }

      // Continue processing the rest of the declarator's parent
      return;
    }

    // Handle variable declarator - rename in init but not in id
    if (node.type === 'VariableDeclarator') {
      if (node.init) {
        this.applyRenames(node.init, currentBindings);
      }
      // id was already handled in identifyDeclarations
      return;
    }

    // Rename identifier references
    if (node.type === 'Identifier') {
      // Check if this identifier should be renamed based on current bindings
      for (const binding of currentBindings) {
        const [oldName, newName] = binding.split('->');
        if (node.name === oldName) {
          node.name = newName;
          return;
        }
      }

      // Also check the global rename map
      if (this.renameMap.has(node.name)) {
        node.name = this.renameMap.get(node.name);
      }
      return;
    }

    // For variable declarations, process each declarator separately
    if (node.type === 'VariableDeclaration') {
      const newBindings = new Set(currentBindings);

      for (const declarator of node.declarations) {
        // First process the init with current bindings
        if (declarator.init) {
          this.applyRenames(declarator.init, currentBindings);
        }

        // Then add this declarator's binding
        if (this.bindingNodes.has(declarator)) {
          const { oldName, newName } = this.bindingNodes.get(declarator);
          declarator.id.name = newName;
          if (oldName !== newName) {
            newBindings.add(oldName + '->' + newName);
          }
        }
      }

      // Update current bindings for subsequent code
      currentBindings = newBindings;
      return;
    }

    // Recurse for other nodes
    for (const key in node) {
      if (key === 'loc' || key === 'range' || key === 'id') continue;
      const child = node[key];
      if (Array.isArray(child)) {
        child.forEach((c) => this.applyRenames(c, currentBindings));
      } else if (child && typeof child === 'object') {
        this.applyRenames(child, currentBindings);
      }
    }
  }
}

/**
 * Parameter substituter - replaces parameter references with argument expressions
 */
class ParameterSubstituter {
  constructor(paramMap) {
    this.paramMap = paramMap; // param name -> argument node
  }

  substitute(node) {
    if (!node || typeof node !== 'object') return node;

    if (node.type === 'Identifier' && this.paramMap.has(node.name)) {
      // Replace parameter with argument
      return cloneNode(this.paramMap.get(node.name));
    }

    // Recurse
    for (const key in node) {
      if (key === 'loc' || key === 'range') continue;
      const child = node[key];
      if (Array.isArray(child)) {
        for (let i = 0; i < child.length; i++) {
          child[i] = this.substitute(child[i]);
        }
      } else if (child && typeof child === 'object') {
        node[key] = this.substitute(child);
      }
    }

    return node;
  }
}

/**
 * Return statement handler - transforms return statements for inlining
 */
class ReturnHandler {
  constructor(resultVarName) {
    this.resultVarName = resultVarName;
    this.hasReturn = false;
    this.hasEarlyReturn = false;
  }

  transform(body) {
    const statements = body.body || [];
    let needsResultVar = false;
    let hasEarlyReturn = false;

    // First pass: check if there are any return statements
    this.checkForReturns(statements);

    // If we have early returns, we need a "returned" flag
    const returnedFlagName = this.hasEarlyReturn
      ? `returned_${this.resultVarName}`
      : null;

    // Transform statements
    const transformed = [];

    for (let i = 0; i < statements.length; i++) {
      const stmt = statements[i];
      const isLastStatement = i === statements.length - 1;
      const result = this.transformStatement(stmt, returnedFlagName, isLastStatement);

      if (result.needsResultVar) needsResultVar = true;
      if (result.hasEarlyReturn) hasEarlyReturn = true;
      transformed.push(...result.statements);
    }

    return { statements: transformed, needsResultVar, hasEarlyReturn, returnedFlagName };
  }

  checkForReturns(statements) {
    for (let i = 0; i < statements.length; i++) {
      const stmt = statements[i];
      if (stmt.type === 'ReturnStatement') {
        this.hasReturn = true;
        // Check if this is an early return (not the last statement)
        if (i < statements.length - 1) {
          this.hasEarlyReturn = true;
        }
      } else if (stmt.type === 'IfStatement') {
        // If statements can contain returns, check them
        const hadEarlyReturnBefore = this.hasEarlyReturn;
        this.checkForReturnsInNode(stmt);
        // If we found returns in the if statement, they're early returns
        // (because execution continues after the if)
        if (this.hasReturn && !hadEarlyReturnBefore && this.hasEarlyReturn) {
          // Already set by checkForReturnsInNode
        } else if (this.hasReturn && i < statements.length - 1) {
          // Returns in if statements are early if there are more statements after
          this.hasEarlyReturn = true;
        }
      } else if (stmt.type === 'BlockStatement') {
        this.checkForReturnsInNode(stmt);
      }
    }
  }

  checkForReturnsInNode(node) {
    if (!node) return;

    if (node.type === 'ReturnStatement') {
      this.hasReturn = true;
      this.hasEarlyReturn = true; // All nested returns are considered early
    } else if (node.type === 'BlockStatement' && node.body) {
      for (const stmt of node.body) {
        this.checkForReturnsInNode(stmt);
      }
    } else if (node.type === 'IfStatement') {
      if (node.consequent) this.checkForReturnsInNode(node.consequent);
      if (node.alternate) this.checkForReturnsInNode(node.alternate);
    }
  }

  statementContainsReturn(stmt) {
    if (!stmt) return false;
    if (stmt.type === 'ReturnStatement') return true;

    if (stmt.type === 'IfStatement') {
      return (
        this.statementContainsReturn(stmt.consequent) ||
        this.statementContainsReturn(stmt.alternate)
      );
    }

    if (stmt.type === 'BlockStatement' && stmt.body) {
      return stmt.body.some((s) => this.statementContainsReturn(s));
    }

    if (stmt.type === 'WhileStatement' || stmt.type === 'ForStatement') {
      return this.statementContainsReturn(stmt.body);
    }

    return false;
  }

  processComplexStatement(stmt, returnedFlagName, isLastStatement) {
    if (stmt.type === 'IfStatement') {
      const consequent = this.transformBlockWithFlag(stmt.consequent, returnedFlagName);
      const alternate = stmt.alternate
        ? this.transformBlockWithFlag(stmt.alternate, returnedFlagName)
        : null;

      const transformedIf = {
        ...stmt,
        consequent: consequent.block,
        alternate: alternate ? alternate.block : null,
      };

      // If this if-statement contains early returns and is not the last statement,
      // we need to wrap it with a check for the returned flag
      if (returnedFlagName && !isLastStatement) {
        return {
          statements: [
            {
              type: 'IfStatement',
              test: {
                type: 'UnaryExpression',
                operator: '!',
                prefix: true,
                argument: { type: 'Identifier', name: returnedFlagName },
              },
              consequent: {
                type: 'BlockStatement',
                body: [transformedIf],
              },
              alternate: null,
            },
          ],
          needsResultVar: consequent.needsResultVar || (alternate?.needsResultVar || false),
          hasEarlyReturn: consequent.hasEarlyReturn || (alternate?.hasEarlyReturn || false),
        };
      }

      return {
        statements: [transformedIf],
        needsResultVar: consequent.needsResultVar || (alternate?.needsResultVar || false),
        hasEarlyReturn: consequent.hasEarlyReturn || (alternate?.hasEarlyReturn || false),
      };
    }

    // For other complex statements, just return as-is
    return { statements: [stmt], needsResultVar: false, hasEarlyReturn: false };
  }

  transformBlockWithFlag(block, returnedFlagName) {
    if (block.type !== 'BlockStatement') {
      return this.transformBlockWithFlag(
        {
          type: 'BlockStatement',
          body: [block],
        },
        returnedFlagName
      );
    }

    let needsResultVar = false;
    let hasEarlyReturn = false;
    const transformed = [];

    for (let i = 0; i < block.body.length; i++) {
      const stmt = block.body[i];
      // In nested blocks, never treat return statements as "last"
      // because they're always early returns from the perspective of the outer function
      const isLastInBlock = false; // Always false for nested blocks
      const result = this.transformStatement(stmt, returnedFlagName, isLastInBlock);
      if (result.needsResultVar) needsResultVar = true;
      if (result.hasEarlyReturn) hasEarlyReturn = true;
      transformed.push(...result.statements);
    }

    return {
      block: { type: 'BlockStatement', body: transformed },
      needsResultVar,
      hasEarlyReturn,
    };
  }

  transformStatement(stmt, returnedFlagName, isLastStatement) {
    if (!stmt) return { statements: [], needsResultVar: false, hasEarlyReturn: false };

    if (stmt.type === 'ReturnStatement') {
      this.hasReturn = true;
      let stmts = [];

      if (stmt.argument) {
        // return value; -> resultVar = value; [returned = true;]
        const assignment = {
          type: 'ExpressionStatement',
          expression: {
            type: 'AssignmentExpression',
            operator: '=',
            left: { type: 'Identifier', name: this.resultVarName },
            right: stmt.argument,
          },
        };

        // If we have early returns and this is the last statement,
        // wrap the assignment with !returned check
        if (returnedFlagName && isLastStatement) {
          stmts.push({
            type: 'IfStatement',
            test: {
              type: 'UnaryExpression',
              operator: '!',
              prefix: true,
              argument: { type: 'Identifier', name: returnedFlagName },
            },
            consequent: {
              type: 'BlockStatement',
              body: [assignment],
            },
            alternate: null,
          });
        } else {
          stmts.push(assignment);

          // Set the returned flag if we have early returns and not the last statement
          if (returnedFlagName && !isLastStatement) {
            stmts.push({
              type: 'ExpressionStatement',
              expression: {
                type: 'AssignmentExpression',
                operator: '=',
                left: { type: 'Identifier', name: returnedFlagName },
                right: { type: 'Literal', value: true },
              },
            });
          }
        }

        return {
          statements: stmts,
          needsResultVar: true,
          hasEarlyReturn: !isLastStatement,
        };
      } else {
        // return; -> [returned = true;]
        if (returnedFlagName && !isLastStatement) {
          stmts.push({
            type: 'ExpressionStatement',
            expression: {
              type: 'AssignmentExpression',
              operator: '=',
              left: { type: 'Identifier', name: returnedFlagName },
              right: { type: 'Literal', value: true },
            },
          });
        }

        return { statements: stmts, needsResultVar: false, hasEarlyReturn: !isLastStatement };
      }
    }

    // Wrap statements with returned check if we have early returns
    if (returnedFlagName) {
      // Check if this statement or its children might have returns
      const hasReturnsInside = this.statementContainsReturn(stmt);

      if (hasReturnsInside) {
        // Process the statement recursively
        const processed = this.processComplexStatement(stmt, returnedFlagName, isLastStatement);
        return processed;
      } else if (!isLastStatement) {
        // Wrap non-last statements in: if (!returned) { stmt }
        return {
          statements: [
            {
              type: 'IfStatement',
              test: {
                type: 'UnaryExpression',
                operator: '!',
                prefix: true,
                argument: { type: 'Identifier', name: returnedFlagName },
              },
              consequent: {
                type: 'BlockStatement',
                body: [stmt],
              },
              alternate: null,
            },
          ],
          needsResultVar: false,
          hasEarlyReturn: false,
        };
      }
    }

    // For if/while/for statements, recurse into their bodies
    if (stmt.type === 'IfStatement') {
      const consequent = this.transformBlock(stmt.consequent);
      const alternate = stmt.alternate ? this.transformBlock(stmt.alternate) : null;

      return {
        statements: [
          {
            ...stmt,
            consequent: consequent.block,
            alternate: alternate ? alternate.block : null,
          },
        ],
        needsResultVar: consequent.needsResultVar || (alternate?.needsResultVar || false),
        hasEarlyReturn: consequent.hasEarlyReturn || (alternate?.hasEarlyReturn || false),
      };
    }

    if (stmt.type === 'BlockStatement') {
      const result = this.transformBlock(stmt);
      return {
        statements: [result.block],
        needsResultVar: result.needsResultVar,
        hasEarlyReturn: result.hasEarlyReturn,
      };
    }

    if (stmt.type === 'WhileStatement' || stmt.type === 'ForStatement') {
      const body = this.transformBlock(stmt.body);
      return {
        statements: [{ ...stmt, body: body.block }],
        needsResultVar: body.needsResultVar,
        hasEarlyReturn: body.hasEarlyReturn,
      };
    }

    return { statements: [stmt], needsResultVar: false, hasEarlyReturn: false };
  }

  transformBlock(block) {
    if (block.type !== 'BlockStatement') {
      const result = this.transformStatement(block, null, false);
      return {
        block: {
          type: 'BlockStatement',
          body: result.statements,
        },
        needsResultVar: result.needsResultVar,
        hasEarlyReturn: result.hasEarlyReturn,
      };
    }

    let needsResultVar = false;
    let hasEarlyReturn = false;
    const transformed = [];

    for (let i = 0; i < block.body.length; i++) {
      const stmt = block.body[i];
      const isLast = i === block.body.length - 1;
      const result = this.transformStatement(stmt, null, isLast);
      if (result.needsResultVar) needsResultVar = true;
      if (result.hasEarlyReturn) hasEarlyReturn = true;
      transformed.push(...result.statements);
    }

    return {
      block: { type: 'BlockStatement', body: transformed },
      needsResultVar,
      hasEarlyReturn,
    };
  }
}

/**
 * Main inliner class
 */
export class Inliner {
  constructor(code, options = {}) {
    this.code = code;
    this.options = {
      prettierOptions: {
        parser: 'babel',
        semi: true,
        singleQuote: true,
        tabWidth: 2,
        trailingComma: 'none',
      },
      ...options,
    };

    this.ast = null;
    this.callGraph = null;
    this.inlineCount = 0;
  }

  parse() {
    this.ast = acorn.parse(this.code, {
      ecmaVersion: 'latest',
      sourceType: 'module',
      locations: true,
      ranges: true,
      checkPrivateFields: false,
    });
  }

  analyze() {
    const analyzer = new CallGraphAnalyzer(this.ast);
    this.callGraph = analyzer.analyze();
  }

  /**
   * Determine which functions should be inlined
   * Strategy: Only inline functions that are called exactly once
   */
  getInlineCandidates() {
    const candidates = [];
    for (const [name, func] of this.callGraph.functions) {
      if (func.callCount === 1) {
        candidates.push(name);
      }
    }
    return candidates;
  }

  /**
   * Inline a function call
   */
  inlineCall(callNode, funcDef, scopeTracker) {
    // Clone the function body
    const bodyClone = cloneNode(funcDef.body);

    // STRATEGY: Rename variables FIRST, then substitute parameters
    // This prevents conflicts between renamed vars and substituted params

    // Step 1: Rename all local variables to avoid conflicts
    const renamer = new SimpleVariableRenamer(scopeTracker);
    renamer.renameInNode(bodyClone);

    // Step 2: Create parameter -> argument mapping
    const paramMap = new Map();
    for (let i = 0; i < funcDef.params.length; i++) {
      const param = funcDef.params[i];
      const arg = callNode.arguments[i];
      if (param.type === 'Identifier' && arg) {
        // Use the potentially renamed parameter name
        const paramName = renamer.getRenamedParam(param.name) || param.name;
        paramMap.set(paramName, arg);
      }
    }

    // Step 3: Substitute parameters with arguments
    const substituter = new ParameterSubstituter(paramMap);
    substituter.substitute(bodyClone);

    // Handle return statements
    const resultVarName = scopeTracker.generateUniqueName('result');
    const returnHandler = new ReturnHandler(resultVarName);
    const { statements, needsResultVar, returnedFlagName } = returnHandler.transform(bodyClone);

    // Build the inlined block
    const inlinedStatements = [];

    if (needsResultVar) {
      // Add result variable declaration
      inlinedStatements.push({
        type: 'VariableDeclaration',
        kind: 'let',
        declarations: [
          {
            type: 'VariableDeclarator',
            id: { type: 'Identifier', name: resultVarName },
            init: null,
          },
        ],
      });
    }

    if (returnedFlagName) {
      // Add returned flag declaration
      inlinedStatements.push({
        type: 'VariableDeclaration',
        kind: 'let',
        declarations: [
          {
            type: 'VariableDeclarator',
            id: { type: 'Identifier', name: returnedFlagName },
            init: { type: 'Literal', value: false },
          },
        ],
      });
    }

    inlinedStatements.push(...statements);

    return {
      statements: inlinedStatements,
      resultVar: needsResultVar ? resultVarName : null,
    };
  }

  /**
   * Transform the AST to inline single-use functions
   */
  transform() {
    const candidates = this.getInlineCandidates();
    console.log(`\nInline candidates (called once):`, candidates);

    // Inline in topological order (leaves first)
    const inlined = new Set();
    let madeProgress = true;

    while (madeProgress) {
      madeProgress = false;

      for (const candidateName of candidates) {
        if (inlined.has(candidateName)) continue;

        const funcDef = this.callGraph.functions.get(candidateName);

        // Check if all of this function's dependencies have been inlined
        const canInline = Array.from(funcDef.calls).every(
          (callee) => !candidates.includes(callee) || inlined.has(callee)
        );

        if (canInline) {
          this.inlineFunction(candidateName);
          inlined.add(candidateName);
          madeProgress = true;
        }
      }
    }

    // Remove inlined functions
    this.removeInlinedFunctions(inlined);
  }

  /**
   * Inline all calls to a specific function
   */
  inlineFunction(funcName) {
    const funcDef = this.callGraph.functions.get(funcName);
    const callSites = this.callGraph.callSites.get(funcName);

    console.log(`  Inlining: ${funcName}`);

    for (const callSite of callSites) {
      const callerFunc = this.callGraph.functions.get(callSite.caller);
      const scopeTracker = new ScopeTracker();

      // Collect existing bindings in the caller
      this.collectBindings(callerFunc.body, scopeTracker);

      // Replace each call node
      this.replaceCallsInNode(callerFunc.body, callSite.nodes, funcDef, scopeTracker);

      this.inlineCount++;
    }
  }

  /**
   * Collect all variable bindings in a scope
   */
  collectBindings(node, scopeTracker) {
    if (!node || typeof node !== 'object') return;

    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier') {
      scopeTracker.addBinding(node.id.name);
    }

    if (node.type === 'FunctionDeclaration' && node.id) {
      scopeTracker.addBinding(node.id.name);
    }

    // Recurse
    for (const key in node) {
      if (key === 'loc' || key === 'range') continue;
      const child = node[key];
      if (Array.isArray(child)) {
        child.forEach((c) => this.collectBindings(c, scopeTracker));
      } else if (child && typeof child === 'object') {
        this.collectBindings(child, scopeTracker);
      }
    }
  }

  /**
   * Replace call nodes with inlined code
   */
  replaceCallsInNode(node, callNodesToReplace, funcDef, scopeTracker) {
    if (!node || typeof node !== 'object') return;

    // Special handling for statement lists
    if (node.type === 'BlockStatement' && node.body) {
      const newBody = [];

      for (const stmt of node.body) {
        if (stmt.type === 'ExpressionStatement' && callNodesToReplace.includes(stmt.expression)) {
          // Replace with inlined code
          const inlined = this.inlineCall(stmt.expression, funcDef, scopeTracker.clone());
          newBody.push(...inlined.statements);
        } else if (
          stmt.type === 'VariableDeclaration' &&
          stmt.declarations.length === 1 &&
          stmt.declarations[0].init &&
          callNodesToReplace.includes(stmt.declarations[0].init)
        ) {
          // Handle: const x = func();
          const declarator = stmt.declarations[0];
          const inlined = this.inlineCall(declarator.init, funcDef, scopeTracker.clone());

          newBody.push(...inlined.statements);

          // Assign result to the declared variable
          if (inlined.resultVar) {
            newBody.push({
              type: 'VariableDeclaration',
              kind: stmt.kind,
              declarations: [
                {
                  type: 'VariableDeclarator',
                  id: declarator.id,
                  init: { type: 'Identifier', name: inlined.resultVar },
                },
              ],
            });
          }
        } else if (
          stmt.type === 'ReturnStatement' &&
          stmt.argument &&
          callNodesToReplace.includes(stmt.argument)
        ) {
          // Handle: return func();
          const inlined = this.inlineCall(stmt.argument, funcDef, scopeTracker.clone());
          newBody.push(...inlined.statements);

          if (inlined.resultVar) {
            newBody.push({
              type: 'ReturnStatement',
              argument: { type: 'Identifier', name: inlined.resultVar },
            });
          }
        } else {
          // Recurse into the statement
          this.replaceCallsInNode(stmt, callNodesToReplace, funcDef, scopeTracker);
          newBody.push(stmt);
        }
      }

      node.body = newBody;
    } else {
      // Recurse into children
      for (const key in node) {
        if (key === 'loc' || key === 'range') continue;
        const child = node[key];
        if (Array.isArray(child)) {
          child.forEach((c) => this.replaceCallsInNode(c, callNodesToReplace, funcDef, scopeTracker));
        } else if (child && typeof child === 'object') {
          this.replaceCallsInNode(child, callNodesToReplace, funcDef, scopeTracker);
        }
      }
    }
  }

  /**
   * Remove inlined function definitions
   */
  removeInlinedFunctions(inlined) {
    this.removeInlinedFromNode(this.ast, inlined);
  }

  removeInlinedFromNode(node, inlined) {
    if (!node || typeof node !== 'object') return;

    if (node.type === 'ClassDeclaration' && node.body && node.body.body) {
      const className = node.id.name;
      node.body.body = node.body.body.filter((member) => {
        if (member.type === 'MethodDefinition') {
          const fullName = `${className}.${member.key.name}`;
          return !inlined.has(fullName);
        }
        return true;
      });
    }

    if (node.type === 'Program' && node.body) {
      node.body = node.body.filter((stmt) => {
        if (stmt.type === 'FunctionDeclaration' && stmt.id) {
          return !inlined.has(stmt.id.name);
        }
        return true;
      });
    }

    // Recurse
    for (const key in node) {
      if (key === 'loc' || key === 'range') continue;
      const child = node[key];
      if (Array.isArray(child)) {
        child.forEach((c) => this.removeInlinedFromNode(c, inlined));
      } else if (child && typeof child === 'object') {
        this.removeInlinedFromNode(child, inlined);
      }
    }
  }

  /**
   * Generate code from AST
   */
  generate() {
    const code = generate(this.ast);
    return prettier.format(code, this.options.prettierOptions);
  }

  /**
   * Run the complete inlining process
   */
  async run() {
    console.log('=== Inlining Process Started ===');

    this.parse();
    console.log('✓ Parsed source code');

    this.analyze();
    console.log(`✓ Analyzed call graph: ${this.callGraph.functions.size} functions found`);

    // Print call counts
    console.log('\nCall counts:');
    for (const [name, func] of this.callGraph.functions) {
      console.log(`  ${name}: called ${func.callCount} time(s)`);
    }

    this.transform();
    console.log(`\n✓ Inlined ${this.inlineCount} call site(s)`);

    const result = await this.generate();
    console.log('✓ Generated output code\n');

    return result;
  }
}

/**
 * Main entry point
 */
export async function inline(code, options) {
  const inliner = new Inliner(code, options);
  return await inliner.run();
}
