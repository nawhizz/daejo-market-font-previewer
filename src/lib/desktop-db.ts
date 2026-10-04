import Database from "@tauri-apps/plugin-sql";
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { MemoDatabase } from "./memo-service";

let connection: Promise<MemoDatabase> | undefined;

export async function getDesktopDatabase(): Promise<MemoDatabase> {
    if (!isTauri()) {
        throw new Error("메모 저장·조회는 설치된 Market Font Lab 앱에서 사용할 수 있습니다.");
    }
    if (!connection) {
        connection = invoke("database_status").then(() => Database.load("sqlite:market-font-lab.sqlite")).then(async database => {
            await invoke("initialize_memo_fonts");
            return database;
        }).catch(error => {
            connection = undefined; // A failed initialization can be retried.
            throw error;
        });
    }
    return connection;
}
