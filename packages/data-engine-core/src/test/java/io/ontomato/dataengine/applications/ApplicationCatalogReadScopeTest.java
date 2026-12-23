package io.ontomato.dataengine.applications;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.ontomato.dataengine.service.QueryAccessService.GrantUser;
import io.ontomato.dataengine.service.authorization.AuthorizationService.CredentialLimit;
import io.ontomato.dataengine.service.authorization.AuthorizationService.VerifiedIdentity;
import io.ontomato.dataengine.service.identity.SaTokenIdentityService;
import io.ontomato.dataengine.service.sys.impl.MemberPrincipalDirectory;
import io.ontomato.dataengine.test.PostgresTestDatabase;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

/** A read about one application must not load, and decode, every other application on the platform. */
class ApplicationCatalogReadScopeTest extends PostgresTestDatabase {
    private static final int BUILTINS = 2;
    private static final int APPS_PER_DOMAIN = 5;

    private final List<Integer> loaded = new ArrayList<>();
    private ApplicationCatalog catalog;

    @BeforeEach void setup() throws Exception {
        new ApplicationCatalogUpgrade(jdbc).afterPropertiesSet();
        var counting = new JdbcTemplate(dataSource) {
            @Override public <T> List<T> query(String sql, RowMapper<T> mapper) {
                return counted(super.query(sql, mapper));
            }
            @Override public <T> List<T> query(String sql, RowMapper<T> mapper, Object... args) {
                return counted(super.query(sql, mapper, args));
            }
        };
        catalog = new ApplicationCatalog(counting, new TransactionTemplate(new DataSourceTransactionManager(dataSource)),
            mock(ApplicationAccess.class), "{}", new ApplicationIconCatalog(new ObjectMapper()),
            mock(SaTokenIdentityService.class), mock(MemberPrincipalDirectory.class),
            EntryAuthorizationFixture.allowEntries(), EntryAuthorizationFixture.allPanelsPresent());

        // The second built-in reserves the page key that every domain application also declares.
        insert("home", null, "home-start");
        insert("ontology", null, "reserved");
        for (var domain : List.of("d1", "d2"))
            for (int i = 0; i < APPS_PER_DOMAIN; i++) insert("app-" + domain + "-" + i, domain, "reserved");
        loaded.clear();
    }

    private <T> List<T> counted(List<T> rows) {
        loaded.add(rows.size());
        return rows;
    }

    private void insert(String id, String domain, String secondPageKey) {
        var uses = List.of(use(id, id + "-main"), use(id, secondPageKey));
        jdbc.update("""
            INSERT INTO sys_application(id,domain_id,owner_service,owner_user_id,kind,names,descriptions,icon,rail,sort,entry,groups,entry_path,panel_uses,updated_at)
            VALUES(?,?,'workbench','author',?,?::jsonb,'{}'::jsonb,'pages','apps',1,?::jsonb,'[]'::jsonb,?,?::jsonb,now())
            """, id, domain, domain == null ? "native" : "panels", JSON.toJSONString(Map.of("en", id)),
            JSONObject.of("path", "/applications/" + id, "renderer", "panels").toJSONString(),
            "/applications/" + id, JSON.toJSONString(uses));
    }

    private static ApplicationPanelUse use(String app, String pageKey) {
        return new ApplicationPanelUse(pageKey, pageKey, "panel-" + app, "/applications/" + app + "/" + pageKey,
            null, Map.of("en", pageKey));
    }

    @Test void readsAboutOneApplicationLoadItAndTheBuiltinsOnly() {
        var subject = EntryAuthorizationFixture.allowEntries()
            .resolveSubject(new VerifiedIdentity("d1", "reader", CredentialLimit.UNRESTRICTED));
        var user = new GrantUser("reader", "d1");

        assertLoads(BUILTINS + 1, () -> assertTrue(catalog
            .panelPlacementAdmissions(subject, Set.of("app-d1-0")).apply("app-d1-0", "app-d1-0-main").decision().allowed()));
        assertLoads(BUILTINS + 1, () -> assertEquals("panel-app-d1-0", catalog
            .panelReadRegistrations("d1", Set.of("app-d1-0")).apply("app-d1-0", "app-d1-0-main").use().panelId()));
        assertLoads(BUILTINS + 1, () -> assertTrue(catalog.admitOpenableEntry("app-d1-0", "app-d1-0-main", subject).allowed()));
        assertLoads(BUILTINS + 1, () -> assertTrue(catalog.admitRegisteredEntry("app-d1-0/app-d1-0-main", subject).allowed()));
        assertLoads(BUILTINS + 1, () -> assertEquals("author", catalog.entryOwnerFacts("d1", "app-d1-0/app-d1-0-main").ownerId()));
        assertLoads(BUILTINS + 1, () -> assertEquals(Set.of("app-d1-0"),
            catalog.registeredApplicationIds("d1", Set.of("app-d1-0", "app-d2-0"))));
        assertLoads(BUILTINS + 1, () -> assertTrue(catalog.canEnter("app-d1-0", user)));
        assertLoads(1, () -> assertEquals("app-d1-0", catalog.require("app-d1-0").getString("id")));
        assertLoads(0, () -> assertThrows(ResponseStatusException.class, () -> catalog.require("app-missing")));
        // Lists still read the whole domain, without the applications of other domains.
        assertLoads(BUILTINS + APPS_PER_DOMAIN, () -> assertEquals(BUILTINS + APPS_PER_DOMAIN,
            catalog.entriesInDomain("d1").size()));
    }

    @Test void narrowerReadsAgreeWithTheFullCatalogue() {
        for (var domain : new String[] {"d1", "d2", "d-empty", null}) {
            var expected = catalog.all().stream().filter(app -> app.getString("domainId") == null
                || app.getString("domainId").equals(domain)).toList();
            assertEquals(expected, catalog.applicationsInDomain(domain));
        }
        // An application of another domain exists, but its entries cannot be entered from here.
        assertFalse(catalog.canEnter("app-d2-0", new GrantUser("reader", "d1")));
        assertThrows(ResponseStatusException.class, () -> catalog.canEnter("app-missing", new GrantUser("reader", "d1")));
        assertEquals(Set.of(), catalog.registeredApplicationIds("d1", Set.of("app-d2-0")));
        // Page keys reserved by a built-in application stay reserved when only one application is read.
        assertEquals(Set.of("app-d1-0/app-d1-0-main", "ontology/reserved"), catalog.registeredEntryIds("d1",
            Set.of("app-d1-0/app-d1-0-main", "app-d1-0/reserved", "ontology/reserved", "app-d2-0/app-d2-0-main", "no-slash")));
    }

    private void assertLoads(int rows, Runnable read) {
        loaded.clear();
        read.run();
        assertEquals(List.of(rows), loaded);
    }
}
