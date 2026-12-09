import { describe, expect, it } from "vitest";
import * as cryptoModule from "./crypto.js";
import * as formatModule from "./format.js";
import * as sdk from "./index.js";
import * as s3Module from "./s3.js";
import * as typesModule from "./types.js";

describe("@shtora/s3poly public exports", () => {
  it("exports error classes", () => {
    expect(typeof sdk.AuthenticationError).toBe("function");
    expect(typeof sdk.FormatError).toBe("function");
    expect(typeof sdk.AbortError).toBe("function");
    expect(typeof sdk.StorageError).toBe("function");
  });

  it("exports crypto functions", () => {
    expect(typeof sdk.initSodium).toBe("function");
    expect(typeof sdk.isSodiumReady).toBe("function");
    expect(typeof sdk.encryptSync).toBe("function");
    expect(typeof sdk.decryptSync).toBe("function");
    expect(typeof sdk.getPreambleLength).toBe("function");
    expect(typeof sdk.getHeaderBytes).toBe("function");
    expect(typeof sdk.getAbytes).toBe("function");
    expect(typeof sdk.getTagMessage).toBe("function");
    expect(typeof sdk.getTagFinal).toBe("function");
    expect(typeof sdk.getKeyBytes).toBe("function");
  });

  it("exports format constants and utilities", () => {
    expect(sdk.PREAMBLE_MAGIC).toEqual(new Uint8Array([0x53, 0x4b, 0x44, 0x43]));
    expect(sdk.VERSION_V1).toBe(0x01);
    expect(sdk.LENGTH_PREFIX_SIZE).toBe(4);
    expect(typeof sdk.MAX_RECORD_BYTES).toBe("number");
    expect(typeof sdk.readPreamble).toBe("function");
    expect(typeof sdk.writePreamble).toBe("function");
    expect(typeof sdk.readRecord).toBe("function");
    expect(typeof sdk.buildRecordAd).toBe("function");
    expect(typeof sdk.encodeRecord).toBe("function");
  });

  it("exports S3 adapter functions", () => {
    expect(typeof sdk.createS3Client).toBe("function");
    expect(typeof sdk.upload).toBe("function");
    expect(typeof sdk.download).toBe("function");
    expect(typeof sdk.createPresignedUploadUrl).toBe("function");
    expect(typeof sdk.createPresignedDownloadUrl).toBe("function");
    expect(typeof sdk.createR2Client).toBe("function");
  });

  it("re-exports the exact references from the source modules", () => {
    expect(sdk.initSodium).toBe(cryptoModule.initSodium);
    expect(sdk.isSodiumReady).toBe(cryptoModule.isSodiumReady);
    expect(sdk.encryptSync).toBe(cryptoModule.encryptSync);
    expect(sdk.decryptSync).toBe(cryptoModule.decryptSync);
    expect(sdk.getPreambleLength).toBe(cryptoModule.getPreambleLength);
    expect(sdk.getHeaderBytes).toBe(cryptoModule.getHeaderBytes);
    expect(sdk.getAbytes).toBe(cryptoModule.getAbytes);
    expect(sdk.getTagMessage).toBe(cryptoModule.getTagMessage);
    expect(sdk.getTagFinal).toBe(cryptoModule.getTagFinal);
    expect(sdk.getKeyBytes).toBe(cryptoModule.getKeyBytes);

    expect(sdk.readPreamble).toBe(formatModule.readPreamble);
    expect(sdk.writePreamble).toBe(formatModule.writePreamble);
    expect(sdk.readRecord).toBe(formatModule.readRecord);
    expect(sdk.buildRecordAd).toBe(formatModule.buildRecordAd);
    expect(sdk.encodeRecord).toBe(formatModule.encodeRecord);
    expect(sdk.PREAMBLE_MAGIC).toBe(formatModule.PREAMBLE_MAGIC);
    expect(sdk.VERSION_V1).toBe(formatModule.VERSION_V1);
    expect(sdk.LENGTH_PREFIX_SIZE).toBe(formatModule.LENGTH_PREFIX_SIZE);
    expect(sdk.MAX_RECORD_BYTES).toBe(formatModule.MAX_RECORD_BYTES);

    expect(sdk.createS3Client).toBe(s3Module.createS3Client);
    expect(sdk.upload).toBe(s3Module.upload);
    expect(sdk.download).toBe(s3Module.download);
    expect(sdk.createPresignedUploadUrl).toBe(s3Module.createPresignedUploadUrl);
    expect(sdk.createPresignedDownloadUrl).toBe(s3Module.createPresignedDownloadUrl);
    expect(sdk.createR2Client).toBe(s3Module.createR2Client);

    expect(sdk.AuthenticationError).toBe(typesModule.AuthenticationError);
    expect(sdk.FormatError).toBe(typesModule.FormatError);
    expect(sdk.AbortError).toBe(typesModule.AbortError);
    expect(sdk.StorageError).toBe(typesModule.StorageError);
  });

  it("MAX_RECORD_BYTES is exactly 1 MiB", () => {
    expect(sdk.MAX_RECORD_BYTES).toBe(1024 * 1024);
  });
});
