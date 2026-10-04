// Serialize every user-data mutation, including resets, across all routes.
let pending: Promise<unknown> = Promise.resolve();
export function runAppMutation<T>(operation: () => Promise<T>): Promise<T> {
    const result = pending.then(operation);
    pending = result.catch(() => undefined);
    return result;
}
