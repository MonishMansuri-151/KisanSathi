import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import { ApiClientError } from '../../services/apiClient';
import { marketplaceApiService } from '../../services/marketplaceApiService';
import { useMarketplaceStore } from '../../stores/marketplaceStore';
import type {
  MarketplaceCompareResponse,
  MarketplaceProductDetailResponse,
  MarketplaceProductListResponse,
} from '../../types/marketplace';
import { MarketplaceComparePage } from '../MarketplaceComparePage';
import { MarketplacePage } from '../MarketplacePage';
import { ProductDetailPage } from '../ProductDetailPage';

function makeProductList(): MarketplaceProductListResponse {
  return {
    items: [
      {
        id: 'prod-1',
        name: 'Neem Soil Cake',
        brand: 'KisanAgro',
        description: 'Organic soil input.',
        category: 'organic_inputs',
        category_label: 'Organic inputs',
        usage_type: 'organic',
        active_ingredients: ['Azadirachtin'],
        supported_crops: ['Tomato'],
        target_conditions: ['Early Blight'],
        image_url: null,
        label_verified: false,
        is_demo: true,
        lowest_price: 280,
        currency: 'INR',
        stock_status: 'in_stock',
        primary_seller_name: 'DEMO Jaipur Store',
        primary_seller_verification_status: 'verified',
        listing_count: 1,
      },
      {
        id: 'prod-2',
        name: 'Unpriced Bio Input',
        brand: null,
        description: 'Bio product without active listing.',
        category: 'bio_pesticides',
        category_label: 'Bio-pesticides',
        usage_type: 'bio_based',
        active_ingredients: ['Trichoderma'],
        supported_crops: ['Wheat'],
        target_conditions: [],
        image_url: null,
        label_verified: false,
        is_demo: false,
        lowest_price: null,
        currency: null,
        stock_status: null,
        primary_seller_name: null,
        primary_seller_verification_status: null,
        listing_count: 0,
      },
    ],
    total: 2,
    page: 1,
    page_size: 12,
    total_pages: 1,
    categories: [{ key: 'organic_inputs', label: 'Organic inputs' }],
  };
}

describe('Marketplace Frontend Pages', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    await i18n.changeLanguage('en');
    useMarketplaceStore.getState().clearCompare();
  });

  it('renders loading, product cards, missing price display, search/filter, and empty/error states', async () => {
    let resolveList!: (data: MarketplaceProductListResponse) => void;
    const pending = new Promise<MarketplaceProductListResponse>((resolve) => {
      resolveList = resolve;
    });

    const listSpy = vi
      .spyOn(marketplaceApiService, 'listProducts')
      .mockReturnValueOnce(pending);

    render(
      <MemoryRouter initialEntries={['/marketplace']}>
        <Routes>
          <Route path="/marketplace" element={<MarketplacePage />} />
          <Route path="/marketplace/compare" element={<div>Compare Page</div>} />
          <Route path="/marketplace/products/:productId" element={<div>Detail Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText(/loading marketplace products/i)).toBeInTheDocument();

    resolveList(makeProductList());

    await waitFor(() => {
      expect(screen.getByText('Neem Soil Cake')).toBeInTheDocument();
    });
    expect(screen.getByText('INR 280.00')).toBeInTheDocument();
    expect(screen.getByText('DEMO Jaipur Store')).toBeInTheDocument();
    expect(screen.getByText('Verified Seller')).toBeInTheDocument();
    expect(screen.getByText('Price unavailable')).toBeInTheDocument();
    expect(screen.getByText('No verified seller listing')).toBeInTheDocument();

    // Filter triggers server-side search and renders empty state when 0 results
    listSpy.mockResolvedValueOnce({
      items: [],
      total: 0,
      page: 1,
      page_size: 12,
      total_pages: 1,
      categories: [],
    });

    fireEvent.change(screen.getByLabelText(/search products/i), {
      target: { value: 'nonexistent' },
    });
    fireEvent.click(screen.getByRole('button', { name: /apply filters/i }));

    await waitFor(() => {
      expect(screen.getByText('No matching products found')).toBeInTheDocument();
    });

    // Error state on retry failure
    listSpy.mockRejectedValueOnce(new ApiClientError('Server down', 503, 'UNAVAILABLE'));
    fireEvent.click(screen.getAllByRole('button', { name: /reset/i })[0]);
    await waitFor(() => {
      expect(screen.getByText('Server down')).toBeInTheDocument();
    });
  });

  it('renders product detail with disabled buy button when URL missing and verified label when present', async () => {
    const detail: MarketplaceProductDetailResponse = {
      id: 'prod-1',
      name: 'Verified Copper Spray',
      brand: 'AgroTest',
      description: 'Copper fungicide.',
      category: 'fungicides',
      category_label: 'Fungicides',
      usage_type: 'chemical',
      active_ingredients: ['Copper Oxychloride'],
      formulation: '50% WP',
      supported_crops: ['Tomato'],
      target_conditions: ['Early Blight'],
      registration_reference: 'REG-123',
      image_url: null,
      label_document_url: null,
      label_verified: true,
      is_demo: false,
      listings: [
        {
          id: 'lst-1',
          price: 420,
          currency: 'INR',
          pack_size: '500',
          unit: 'g',
          stock_status: 'in_stock',
          purchase_url: null,
          listing_status: 'approved',
          last_verified_at: null,
          is_demo: false,
          seller: {
            id: 's1',
            business_name: 'Jaipur Agro Kendra',
            region: 'Jaipur',
            contact: '9990001111',
            verification_status: 'verified',
            verified_at: null,
            is_demo: false,
            approved_review_count: 2,
            average_rating: 4.5,
          },
        },
      ],
      verified_labels: [
        {
          id: 'lbl-1',
          approved_crops: ['Tomato'],
          target_pests_or_diseases: ['Early Blight'],
          active_ingredient: 'Copper Oxychloride',
          formulation: '50% WP',
          approved_dosage: '2.5 g per litre of water',
          application_method: 'Foliar spray',
          water_volume_or_basis: null,
          pre_harvest_interval: '7 days',
          re_entry_period: '24 hours',
          ppe_requirements: 'Gloves and mask',
          safety_precautions: ['Avoid drift'],
          toxicity_information: 'Moderately toxic',
          antidote_information: null,
          label_source: 'Official Label',
          label_document_reference: null,
          verification_status: 'verified',
          verified_at: null,
        },
      ],
      label_notice: null,
    };

    vi.spyOn(marketplaceApiService, 'getProductDetail').mockResolvedValueOnce(detail);

    render(
      <MemoryRouter initialEntries={['/marketplace/products/prod-1']}>
        <Routes>
          <Route path="/marketplace/products/:productId" element={<ProductDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Verified Copper Spray')).toBeInTheDocument();
    });
    expect(screen.getByText('2.5 g per litre of water')).toBeInTheDocument();
    expect(screen.getByText('Gloves and mask')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /no verified external purchase link available/i })
    ).toBeDisabled();
  });

  it('compares up to 3 products and shows Not available for missing fields', async () => {
    useMarketplaceStore.setState({ compareIds: ['p1', 'p2', 'p3'] });
    // Attempting a 4th product sets limit message
    useMarketplaceStore.getState().toggleCompareId('p4');
    expect(useMarketplaceStore.getState().compareIds).toHaveLength(3);
    expect(useMarketplaceStore.getState().compareLimitMessage).toMatch(/maximum of 3/i);

    const compareData: MarketplaceCompareResponse = {
      items: [
        {
          id: 'p1',
          name: 'Product A',
          brand: 'Brand A',
          category: 'organic_inputs',
          category_label: 'Organic inputs',
          usage_type: 'organic',
          active_ingredients: ['Neem'],
          formulation: null,
          supported_crops: ['Tomato'],
          target_conditions: ['Early Blight'],
          lowest_price: 250,
          currency: 'INR',
          stock_status: 'in_stock',
          seller_name: 'Seller A',
          seller_verification_status: 'verified',
          purchase_url: null,
          label_verified: false,
          approved_dosage: null,
          pre_harvest_interval: null,
          is_demo: true,
        },
        {
          id: 'p2',
          name: 'Product B',
          brand: null,
          category: 'fungicides',
          category_label: 'Fungicides',
          usage_type: 'chemical',
          active_ingredients: ['Copper'],
          formulation: 'WP',
          supported_crops: ['Tomato'],
          target_conditions: ['Early Blight'],
          lowest_price: null,
          currency: null,
          stock_status: null,
          seller_name: null,
          seller_verification_status: null,
          purchase_url: null,
          label_verified: true,
          approved_dosage: '2.5 g/L',
          pre_harvest_interval: '7 days',
          is_demo: false,
        },
      ],
    };

    vi.spyOn(marketplaceApiService, 'compareProducts').mockResolvedValueOnce(compareData);

    render(
      <MemoryRouter initialEntries={['/marketplace/compare']}>
        <Routes>
          <Route path="/marketplace/compare" element={<MarketplaceComparePage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Product A').length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.getAllByText('Product B').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('2.5 g/L').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Not available').length).toBeGreaterThanOrEqual(1);
  });
});
