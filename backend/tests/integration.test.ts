import { describe, test, expect } from "bun:test";
import { api, authenticatedApi, signUpTestUser, expectStatus, connectWebSocket, connectAuthenticatedWebSocket, waitForMessage } from "./helpers";

describe("API Integration Tests", () => {
  // Shared state for chaining tests (e.g., created resource IDs, auth tokens)
  let authToken: string;
  let scriptId: string;

  describe("Scripts API", () => {
    test("Sign up test user", async () => {
      const { token, user } = await signUpTestUser();
      authToken = token;
      expect(authToken).toBeDefined();
      expect(user).toBeDefined();
    });

    test("List scripts (empty initially)", async () => {
      const res = await authenticatedApi("/api/scripts", authToken);
      await expectStatus(res, 200);
      const data = await res.json();
      expect(data).toHaveProperty("scripts");
      expect(Array.isArray(data.scripts)).toBe(true);
    });

    test("Create script", async () => {
      const res = await authenticatedApi("/api/scripts", authToken, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Test Script",
          content: "console.log('hello');",
          language: "javascript",
          settings: { theme: "dark" },
        }),
      });
      await expectStatus(res, 201);
      const data = await res.json();
      expect(data).toHaveProperty("script");
      expect(data.script).toHaveProperty("id");
      expect(data.script).toHaveProperty("title", "Test Script");
      expect(data.script).toHaveProperty("content", "console.log('hello');");
      expect(data.script).toHaveProperty("language", "javascript");
      expect(data.script).toHaveProperty("settings");
      scriptId = data.script.id;
    });

    test("Create script without required fields (missing content)", async () => {
      const res = await authenticatedApi("/api/scripts", authToken, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Incomplete Script",
        }),
      });
      await expectStatus(res, 400);
    });

    test("Create script without required fields (missing title)", async () => {
      const res = await authenticatedApi("/api/scripts", authToken, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: "console.log('no title');",
        }),
      });
      await expectStatus(res, 400);
    });

    test("Create script with title exceeding maxLength", async () => {
      const longTitle = "a".repeat(201);
      const res = await authenticatedApi("/api/scripts", authToken, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: longTitle,
          content: "console.log('long title');",
        }),
      });
      await expectStatus(res, 400);
    });

    test("List scripts (returns created script)", async () => {
      const res = await authenticatedApi("/api/scripts", authToken);
      await expectStatus(res, 200);
      const data = await res.json();
      expect(data.scripts.length).toBeGreaterThan(0);
      const found = data.scripts.find((s: any) => s.id === scriptId);
      expect(found).toBeDefined();
      expect(found.title).toBe("Test Script");
    });

    test("Get script by ID", async () => {
      const res = await authenticatedApi(`/api/scripts/${scriptId}`, authToken);
      await expectStatus(res, 200);
      const data = await res.json();
      expect(data).toHaveProperty("script");
      expect(data.script.id).toBe(scriptId);
      expect(data.script.title).toBe("Test Script");
      expect(data.script.content).toBe("console.log('hello');");
    });

    test("Get script with invalid UUID format", async () => {
      const res = await authenticatedApi("/api/scripts/invalid-uuid", authToken);
      await expectStatus(res, 400);
    });

    test("Get nonexistent script", async () => {
      const res = await authenticatedApi(
        "/api/scripts/00000000-0000-0000-0000-000000000000",
        authToken
      );
      await expectStatus(res, 404);
    });

    test("Update script", async () => {
      const res = await authenticatedApi(`/api/scripts/${scriptId}`, authToken, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Updated Test Script",
          content: "console.log('updated');",
          language: "typescript",
        }),
      });
      await expectStatus(res, 200);
      const data = await res.json();
      expect(data.script.title).toBe("Updated Test Script");
      expect(data.script.content).toBe("console.log('updated');");
      expect(data.script.language).toBe("typescript");
    });

    test("Update script with partial data", async () => {
      const res = await authenticatedApi(`/api/scripts/${scriptId}`, authToken, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Partially Updated",
        }),
      });
      await expectStatus(res, 200);
      const data = await res.json();
      expect(data.script.title).toBe("Partially Updated");
      // Content should remain unchanged
      expect(data.script.content).toBe("console.log('updated');");
    });

    test("Update script with title exceeding maxLength", async () => {
      const longTitle = "a".repeat(201);
      const res = await authenticatedApi(`/api/scripts/${scriptId}`, authToken, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: longTitle }),
      });
      await expectStatus(res, 400);
    });

    test("Update nonexistent script", async () => {
      const res = await authenticatedApi(
        "/api/scripts/00000000-0000-0000-0000-000000000000",
        authToken,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: "Updated" }),
        }
      );
      await expectStatus(res, 404);
    });

    test("Duplicate script", async () => {
      const res = await authenticatedApi(
        `/api/scripts/${scriptId}/duplicate`,
        authToken,
        {
          method: "POST",
        }
      );
      await expectStatus(res, 201);
      const data = await res.json();
      expect(data).toHaveProperty("script");
      expect(data.script).toHaveProperty("id");
      expect(data.script.id).not.toBe(scriptId);
      // Duplicated script should have similar content but different ID
      expect(data.script.content).toBe("console.log('updated');");
    });

    test("Duplicate nonexistent script", async () => {
      const res = await authenticatedApi(
        "/api/scripts/00000000-0000-0000-0000-000000000000/duplicate",
        authToken,
        {
          method: "POST",
        }
      );
      await expectStatus(res, 404);
    });

    test("Delete script", async () => {
      const res = await authenticatedApi(`/api/scripts/${scriptId}`, authToken, {
        method: "DELETE",
      });
      await expectStatus(res, 204);
    });

    test("Get deleted script (should be 404)", async () => {
      const res = await authenticatedApi(`/api/scripts/${scriptId}`, authToken);
      await expectStatus(res, 404);
    });

    test("Delete nonexistent script", async () => {
      const res = await authenticatedApi(
        "/api/scripts/00000000-0000-0000-0000-000000000000",
        authToken,
        {
          method: "DELETE",
        }
      );
      await expectStatus(res, 404);
    });

    test("List scripts without authentication", async () => {
      const res = await api("/api/scripts");
      await expectStatus(res, 401);
    });

    test("Create script without authentication", async () => {
      const res = await api("/api/scripts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Unauthorized Script",
          content: "code",
        }),
      });
      await expectStatus(res, 401);
    });

    test("Get script without authentication", async () => {
      const res = await api("/api/scripts/00000000-0000-0000-0000-000000000000");
      await expectStatus(res, 401);
    });

    test("Update script without authentication", async () => {
      const res = await api(
        "/api/scripts/00000000-0000-0000-0000-000000000000",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: "Updated" }),
        }
      );
      await expectStatus(res, 401);
    });

    test("Delete script without authentication", async () => {
      const res = await api(
        "/api/scripts/00000000-0000-0000-0000-000000000000",
        {
          method: "DELETE",
        }
      );
      await expectStatus(res, 401);
    });

    test("Duplicate script without authentication", async () => {
      const res = await api(
        "/api/scripts/00000000-0000-0000-0000-000000000000/duplicate",
        {
          method: "POST",
        }
      );
      await expectStatus(res, 401);
    });
  });
});
