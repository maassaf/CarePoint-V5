import {
  Injectable,
  InternalServerErrorException,
  type OnModuleDestroy,
} from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import { constants, type Stats } from "node:fs";
import { lstat, mkdir, open, rename, unlink, type FileHandle } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  createProductionGcpObjectStorageRuntime,
  type GcpObjectStorageRuntime,
} from "../../infrastructure/cloud/gcp-object-storage-runtime";
import {
  createProductionOciObjectStorageRuntime,
  type OciObjectStorageRuntime,
} from "../../infrastructure/cloud/oci-object-storage-runtime";

@Injectable()
export class TransportReportArtifactStorageService implements OnModuleDestroy {
  private gcpRuntimePromise?: Promise<GcpObjectStorageRuntime>;
  private ociRuntimePromise?: Promise<OciObjectStorageRuntime>;

  async putCsv(objectKey: string, csv: string): Promise<{ provider: string }> {
    this.assertSafeObjectKey(objectKey);
    if (process.env.NODE_ENV !== "production") {
      const directory = await this.localDirectory();
      const leaf = this.localPath(objectKey, directory);
      // A random exclusive temporary file prevents symlink and hardlink writes.
      // Rename replaces only the leaf entry, never a referenced external file.
      const temporary = join("/proc/self/fd", String(directory.fd), randomUUID() + ".tmp");
      let created = false;
      try {
        await this.assertPrivateLeaf(leaf, true);
        const handle = await open(
          temporary,
          constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
          0o600,
        );
        created = true;
        try {
          await handle.writeFile(csv, "utf8");
          await handle.sync();
        } finally {
          await handle.close();
        }
        await this.assertPrivateLeaf(leaf, true);
        await rename(temporary, leaf);
        created = false;
      } finally {
        if (created) {
          try {
            await unlink(temporary);
          } catch (error) {
            if (!this.isMissingLocalFile(error)) throw error;
          }
        }
        await directory.close();
      }
      return { provider: "LOCAL_PRIVATE" };
    }

    const cloud = process.env.CAREPOINT_CLOUD_PROVIDER?.trim();
    if (cloud === "gcp") {
      await (await this.gcpRuntime()).putString(
        "transport-management-reports",
        objectKey,
        csv,
        {
          contentType: "text/csv; charset=utf-8",
          metadata: {
            carepoint: "transport-management-report",
            sanitized: "true",
            public: "false",
          },
        },
      );
      return { provider: "GCP_CLOUD_STORAGE" };
    }
    if (cloud === "oci") {
      await (await this.ociRuntime()).putString(
        "transport-management-reports",
        objectKey,
        csv,
        {
          contentType: "text/csv; charset=utf-8",
          metadata: {
            carepoint: "transport-management-report",
            sanitized: "true",
            public: "false",
          },
        },
      );
      return { provider: "OCI_OBJECT_STORAGE" };
    }

    throw new InternalServerErrorException(
      "Transport report artifact storage requires the approved production cloud object-storage runtime.",
    );
  }

  async getCsv(objectKey: string): Promise<string> {
    this.assertSafeObjectKey(objectKey);
    if (process.env.NODE_ENV !== "production") {
      const directory = await this.localDirectory();
      try {
        const leaf = this.localPath(objectKey, directory);
        await this.assertPrivateLeaf(leaf, false);
        const handle = await open(leaf, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        try {
          this.assertPrivateRegular((await handle.stat()));
          return await handle.readFile("utf8");
        } finally {
          await handle.close();
        }
      } finally {
        await directory.close();
      }
    }

    const cloud = process.env.CAREPOINT_CLOUD_PROVIDER?.trim();
    if (cloud === "gcp") {
      return (await this.gcpRuntime()).getString(
        "transport-management-reports",
        objectKey,
      );
    }
    if (cloud === "oci") {
      return (await this.ociRuntime()).getString(
        "transport-management-reports",
        objectKey,
      );
    }
    throw new InternalServerErrorException(
      "Transport report artifact storage requires the approved production cloud object-storage runtime.",
    );
  }

  async deleteCsv(objectKey: string): Promise<void> {
    this.assertSafeObjectKey(objectKey);
    if (process.env.NODE_ENV !== "production") {
      const directory = await this.localDirectory();
      try {
        const leaf = this.localPath(objectKey, directory);
        if (!await this.assertPrivateLeaf(leaf, true)) return;
        try {
          // unlink never follows a leaf symlink, including during a race.
          await unlink(leaf);
        } catch (error) {
          if (!this.isMissingLocalFile(error)) throw error;
        }
      } finally {
        await directory.close();
      }
      return;
    }

    const cloud = process.env.CAREPOINT_CLOUD_PROVIDER?.trim();
    if (cloud === "gcp") {
      await (await this.gcpRuntime()).delete(
        "transport-management-reports",
        objectKey,
      );
      return;
    }
    if (cloud === "oci") {
      await (await this.ociRuntime()).delete(
        "transport-management-reports",
        objectKey,
      );
      return;
    }
    throw new InternalServerErrorException(
      "Transport report artifact storage requires the approved production cloud object-storage runtime.",
    );
  }

  encodeCsv(
    columns: readonly string[],
    rows: ReadonlyArray<Record<string, unknown>>,
  ): string {
    const line = (values: unknown[]) => values.map((value) => this.csvCell(value)).join(",");
    return "\uFEFF" + [
      line([...columns]),
      ...rows.map((row) => line(columns.map((column) => row[column]))),
    ].join("\r\n") + "\r\n";
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([
      this.closeRuntime(this.gcpRuntimePromise),
      this.closeRuntime(this.ociRuntimePromise),
    ]);
  }

  private csvCell(value: unknown): string {
    let text = value == null ? "" : String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }

  // Linux /proc/self/fd paths pin the *opened directory inode*. If /tmp's
  // predictable root is swapped for a symlink after validation, subsequent
  // leaf operations remain anchored to the original private directory.
  private async localDirectory(): Promise<FileHandle> {
    const root = resolve("/tmp/carepoint-transport-reports");
    await mkdir(root, { recursive: true, mode: 0o700 });
    const handle = await open(root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
    try {
      const stat = await handle.stat();
      if (!stat.isDirectory() || stat.uid !== process.getuid?.() || (stat.mode & 0o077) !== 0) {
        throw new InternalServerErrorException("Transport report artifact root is not a private owned directory.");
      }
      return handle;
    } catch (error) {
      await handle.close();
      throw error;
    }
  }

  private localPath(objectKey: string, directory: FileHandle): string {
    this.assertSafeObjectKey(objectKey);
    const storageId = createHash("sha256").update(objectKey, "utf8").digest("hex");
    return join("/proc/self/fd", String(directory.fd), storageId + ".csv");
  }

  private assertPrivateRegular(stat: Stats): void {
    if (!stat.isFile() || stat.nlink !== 1 || stat.uid !== process.getuid?.() ||
        (stat.mode & 0o077) !== 0) {
      throw new InternalServerErrorException("Transport report artifact is not a private regular file.");
    }
  }

  private async assertPrivateLeaf(path: string, allowMissing: boolean): Promise<boolean> {
    try {
      // lstat rejects malicious leaf symlinks rather than dereferencing them.
      this.assertPrivateRegular(await lstat(path));
      return true;
    } catch (error) {
      if (allowMissing && this.isMissingLocalFile(error)) return false;
      throw error;
    }
  }

  private isMissingLocalFile(error: unknown): boolean {
    return Boolean(error && typeof error === "object" && "code" in error && error.code === "ENOENT");
  }

  private assertSafeObjectKey(objectKey: string): void {
    if (
      !objectKey ||
      objectKey.length > 900 ||
      !/^[A-Za-z0-9/_\-.]+$/.test(objectKey) ||
      objectKey.includes("..")
    ) {
      throw new InternalServerErrorException(
        "Unsafe transport report artifact object key.",
      );
    }
  }

  private async gcpRuntime(): Promise<GcpObjectStorageRuntime> {
    if (!this.gcpRuntimePromise) {
      this.gcpRuntimePromise = createProductionGcpObjectStorageRuntime(process.env).then(
        (runtime) => {
          if (!runtime) {
            throw new InternalServerErrorException(
              "GCP Cloud Storage runtime is unavailable for transport report artifacts.",
            );
          }
          return runtime;
        },
      );
    }
    return this.gcpRuntimePromise;
  }

  private async ociRuntime(): Promise<OciObjectStorageRuntime> {
    if (!this.ociRuntimePromise) {
      this.ociRuntimePromise = createProductionOciObjectStorageRuntime(process.env).then(
        (runtime) => {
          if (!runtime) {
            throw new InternalServerErrorException(
              "OCI Object Storage runtime is unavailable for transport report artifacts.",
            );
          }
          return runtime;
        },
      );
    }
    return this.ociRuntimePromise;
  }

  private async closeRuntime(
    runtimePromise: Promise<{ close(): Promise<void> }> | undefined,
  ): Promise<void> {
    if (!runtimePromise) return;
    try {
      await (await runtimePromise).close();
    } catch {
      // Best-effort runtime cleanup.
    }
  }
}
