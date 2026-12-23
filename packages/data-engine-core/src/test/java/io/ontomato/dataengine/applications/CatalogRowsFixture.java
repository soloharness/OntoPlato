package io.ontomato.dataengine.applications;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anySet;
import static org.mockito.Mockito.doAnswer;

import com.alibaba.fastjson2.JSONObject;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.function.Predicate;

/** Lets a mocked or spied catalog answer its narrower reads from the rows a test gives {@link ApplicationCatalog#all()}. */
public final class CatalogRowsFixture {
    private CatalogRowsFixture() {}

    public static ApplicationCatalog fromAll(ApplicationCatalog catalog) {
        doAnswer(call -> rows(catalog, app -> inDomain(app, call.getArgument(0))))
            .when(catalog).applicationsInDomain(any());
        doAnswer(call -> {
            Set<String> ids = call.getArgument(1);
            return rows(catalog, app -> builtin(app)
                || inDomain(app, call.getArgument(0)) && ids.contains(app.getString("id")));
        }).when(catalog).applicationsInDomain(any(), anySet());
        doAnswer(call -> rows(catalog, app -> builtin(app) || Objects.equals(call.getArgument(0), app.getString("id"))))
            .when(catalog).applicationWithBuiltins(any());
        doAnswer(call -> rows(catalog, app -> Objects.equals(call.getArgument(0), app.getString("id"))).stream().findFirst())
            .when(catalog).find(any());
        return catalog;
    }

    private static List<JSONObject> rows(ApplicationCatalog catalog, Predicate<JSONObject> selected) {
        return catalog.all().stream().filter(selected).toList();
    }

    private static boolean builtin(JSONObject app) {
        return app.getString("domainId") == null;
    }

    private static boolean inDomain(JSONObject app, String domainId) {
        return builtin(app) || Objects.equals(domainId, app.getString("domainId"));
    }
}
