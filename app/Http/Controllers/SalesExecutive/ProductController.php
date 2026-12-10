<?php

namespace App\Http\Controllers\SalesExecutive;

use App\Actions\SalesExecutive\SalesExecutiveContext;
use App\Actions\SalesExecutive\SalesExecutivePermissions;
use App\Http\Controllers\Controller;
use App\Models\Department;
use App\Models\Product;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Read-only department product/service catalog for Sales Executives. Pricing is
 * never editable from this module; quotations still revalidate every price.
 */
class ProductController extends Controller
{
    public function __construct(
        private readonly SalesExecutiveContext $context,
    ) {}

    public function index(Request $request): Response
    {
        $this->context->authorize($request, SalesExecutivePermissions::PRODUCTS_VIEW);
        $department = $this->context->department($request);

        $search = $request->string('search')->toString();
        $status = $request->string('status')->toString();

        $query = Product::query()->where('department_id', $department->id);

        $query->when($search !== '', function (Builder $builder) use ($search): void {
            $term = '%'.$search.'%';
            $builder->where(function (Builder $inner) use ($term): void {
                $inner->where('name', 'like', $term)
                    ->orWhere('sku', 'like', $term)
                    ->orWhere('description', 'like', $term)
                    ->orWhere('category', 'like', $term)
                    ->orWhere('specifications', 'like', $term);
            });
        });

        $query->when(in_array($status, [Product::STATUS_ACTIVE, Product::STATUS_INACTIVE], true), fn (Builder $builder) => $builder->where('status', $status));

        $paginator = $query->orderBy('name')
            ->paginate(15, ['*'], 'product_page')
            ->withQueryString();

        return Inertia::render('sales-executive/products/index', [
            'department' => $this->departmentPayload($department),
            'products' => [
                'data' => collect($paginator->items())->map(fn (Product $product): array => [
                    ...$this->productPayload($product),
                    'updated_at' => $product->updated_at?->toIso8601String(),
                ])->all(),
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
            'filters' => ['search' => $search, 'status' => $status],
            // This role is intentionally read-only. Department pricing changes are
            // performed by authorized administrators outside this module.
            'canManagePricing' => false,
        ]);
    }

    /**
     * Active catalog search used by quotation line pickers. Only the current
     * department's active products are ever returned.
     */
    public function searchJson(Request $request): JsonResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::PRODUCTS_VIEW);
        $department = $this->context->department($request);
        $search = trim($request->string('search')->toString());
        $perPage = min(20, max(1, $request->integer('per_page', 10)));

        $query = Product::query()
            ->where('department_id', $department->id)
            ->where('status', Product::STATUS_ACTIVE);

        if ($search !== '') {
            $term = '%'.$search.'%';
            $query->where(function (Builder $inner) use ($term): void {
                $inner->where('name', 'like', $term)
                    ->orWhere('sku', 'like', $term)
                    ->orWhere('description', 'like', $term)
                    ->orWhere('category', 'like', $term)
                    ->orWhere('specifications', 'like', $term);
            });
        }

        $paginator = $query->orderBy('name')
            ->paginate($perPage, ['*'], 'page', max(1, $request->integer('page', 1)));

        return response()->json([
            'data' => collect($paginator->items())->map(fn (Product $product): array => $this->productPayload($product))->all(),
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
        ]);
    }

    public function showJson(Request $request, Product $product): JsonResponse
    {
        $this->context->authorize($request, SalesExecutivePermissions::PRODUCTS_VIEW);
        $department = $this->context->department($request);

        if ($product->department_id !== $department->id || ! $product->isActive()) {
            abort(404);
        }

        return response()->json(['data' => $this->productPayload($product)]);
    }

    /**
     * @return array<string, mixed>
     */
    private function productPayload(Product $product): array
    {
        return [
            'id' => $product->id,
            'name' => $product->name,
            'code' => $product->sku,
            'sku' => $product->sku,
            'description' => $product->description,
            'category' => $product->category,
            'specifications' => $product->specifications,
            'unit_price' => round((float) $product->unit_price, 2),
            'currency' => $product->currency ?: 'USD',
            'unit' => $product->unit,
            'tax_rate' => round((float) $product->tax_rate, 2),
            'max_discount_percent' => round((float) ($product->max_discount_percent ?? 0), 2),
            'status' => $product->status,
            'department' => [
                'id' => $product->department_id,
            ],
        ];
    }

    /**
     * @return array{id:int, name:string, code:?string, status:string}
     */
    private function departmentPayload(Department $department): array
    {
        return [
            'id' => $department->id,
            'name' => $department->name,
            'code' => $department->code,
            'status' => $department->status,
        ];
    }
}
