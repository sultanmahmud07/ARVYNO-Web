"use client";

import React, { useState, useEffect, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCart } from "@/hooks/use-cart";
import { createOrder } from "@/lib/services/order-service";
import {
  GeoDivision,
  GeoDistrict,
  GeoUpazila,
  GeoUnion,
  FALLBACK_DIVISIONS,
  getDivisions,
  getDistrictsByDivision,
  getUpazilasByDistrict,
  getUnionsByUpazila,
} from "@/lib/services/geo-service";
import { CustomerInfo, DeliveryZone } from "@/types/order";
import { DELIVERY_CONFIG } from "@/lib/constants";
import { formatPrice } from "@/lib/utils";
import * as fbq from "@/lib/fpixel";
import { gtmEcommerceEvent } from "@/lib/gtm";
import { Breadcrumb } from "@/components/common/breadcrumb";
import {
  ShieldCheck,
  Truck,
  CheckCircle2,
  Lock,
  ArrowRight,
  ShoppingBag,
  AlertCircle,
  Building,
  MapPin,
  Loader2,
} from "lucide-react";

const DHAKA_METRO_OPTION_ID = "__dhaka_metro__";
const DHAKA_METRO_LABEL = "Dhaka City / Metro Area";

export default function CheckoutPage() {
  const router = useRouter();
  const { items, summary, clearCart, isLoaded } = useCart();

  const [zone, setZone] = useState<DeliveryZone>("inside_dhaka");
  const [formData, setFormData] = useState<{
    fullName: string;
    phone: string;
    email: string;
    address: string;
    division: string;
    city: string;
    upazila: string;
    union: string;
    deliveryNote: string;
  }>({
    fullName: "",
    phone: "",
    email: "",
    address: "",
    division: "Dhaka",
    city: "Dhaka",
    upazila: "",
    union: "",
    deliveryNote: "",
  });

  // Bangladesh Geo API state (https://bdapis.pro.bd/geo/v2.0)
  const [divisions, setDivisions] = useState<GeoDivision[]>([]);
  const [districts, setDistricts] = useState<GeoDistrict[]>([]);
  const [upazilas, setUpazilas] = useState<GeoUpazila[]>([]);
  const [unions, setUnions] = useState<GeoUnion[]>([]);

  const [selectedDivisionId, setSelectedDivisionId] = useState<string>("");
  const [selectedDistrictId, setSelectedDistrictId] = useState<string>("");
  const [selectedUpazilaId, setSelectedUpazilaId] = useState<string>("");
  const [selectedUnionId, setSelectedUnionId] = useState<string>("");

  const [loadingDivisions, setLoadingDivisions] = useState<boolean>(true);
  const [loadingDistricts, setLoadingDistricts] = useState<boolean>(false);
  const [loadingUpazilas, setLoadingUpazilas] = useState<boolean>(false);
  const [loadingUnions, setLoadingUnions] = useState<boolean>(false);
  const [geoFallbackMode, setGeoFallbackMode] = useState<boolean>(false);

  const pendingAutoSelectDhakaDistrict = useRef<boolean>(true);

  const [errors, setErrors] = useState<{ [key: string]: string }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 1. Load all Bangladesh Divisions from bdapis.pro.bd on mount
  useEffect(() => {
    let active = true;
    async function loadDivisions() {
      setLoadingDivisions(true);
      try {
        const list = await getDivisions();
        if (!active) return;
        const resolved = list.length > 0 ? list : FALLBACK_DIVISIONS;
        setDivisions(resolved);
        setGeoFallbackMode(false);

        const dhakaDiv = resolved.find(
          (d) => d.name.toLowerCase() === "dhaka"
        );
        if (dhakaDiv) {
          setSelectedDivisionId(dhakaDiv.id);
          setFormData((prev) => ({ ...prev, division: dhakaDiv.name }));
        }
      } catch {
        if (!active) return;
        setDivisions(FALLBACK_DIVISIONS);
        setGeoFallbackMode(true);
      } finally {
        if (active) setLoadingDivisions(false);
      }
    }
    loadDivisions();
    return () => {
      active = false;
    };
  }, []);

  // 2. Load Districts whenever Division changes
  useEffect(() => {
    if (!selectedDivisionId) return;

    let active = true;
    async function loadDistricts() {
      setLoadingDistricts(true);
      try {
        const list = await getDistrictsByDivision(selectedDivisionId);
        if (!active) return;
        setDistricts(list);
        setGeoFallbackMode(false);

        if (pendingAutoSelectDhakaDistrict.current) {
          pendingAutoSelectDhakaDistrict.current = false;
          const dhakaDist = list.find(
            (dist) => dist.name.toLowerCase() === "dhaka"
          );
          if (dhakaDist) {
            setSelectedDistrictId(dhakaDist.id);
            setFormData((prev) => ({ ...prev, city: dhakaDist.name }));
            setZone("inside_dhaka");
          }
        }
      } catch {
        if (!active) return;
        setDistricts([]);
        setGeoFallbackMode(true);
      } finally {
        if (active) setLoadingDistricts(false);
      }
    }
    loadDistricts();
    return () => {
      active = false;
    };
  }, [selectedDivisionId]);

  // 3. Load Upazilas whenever District changes
  useEffect(() => {
    if (!selectedDistrictId) return;

    let active = true;
    async function loadUpazilas() {
      setLoadingUpazilas(true);
      try {
        const list = await getUpazilasByDistrict(selectedDistrictId);
        if (!active) return;
        setUpazilas(list);
      } catch {
        if (!active) return;
        setUpazilas([]);
      } finally {
        if (active) setLoadingUpazilas(false);
      }
    }
    loadUpazilas();
    return () => {
      active = false;
    };
  }, [selectedDistrictId]);

  // 4. Load Unions whenever Upazila changes
  useEffect(() => {
    if (!selectedUpazilaId || selectedUpazilaId === DHAKA_METRO_OPTION_ID) {
      return;
    }

    let active = true;
    async function loadUnions() {
      setLoadingUnions(true);
      try {
        const list = await getUnionsByUpazila(selectedUpazilaId);
        if (!active) return;
        setUnions(list);
      } catch {
        if (!active) return;
        setUnions([]);
      } finally {
        if (active) setLoadingUnions(false);
      }
    }
    loadUnions();
    return () => {
      active = false;
    };
  }, [selectedUpazilaId]);

  // Recalculate delivery fee dynamically based on selected zone & free delivery threshold
  const isFreeDelivery = summary.subtotal >= DELIVERY_CONFIG.freeDeliveryThreshold;
  const currentDeliveryFee =
    summary.subtotal === 0
      ? 0
      : isFreeDelivery
        ? 0
        : zone === "inside_dhaka"
          ? DELIVERY_CONFIG.insideDhaka
          : DELIVERY_CONFIG.outsideDhaka;

  const currentTotal = summary.subtotal + currentDeliveryFee;

  const hasTrackedCheckout = useRef(false);
  useEffect(() => {
    if (isLoaded && items.length > 0 && !hasTrackedCheckout.current) {
      hasTrackedCheckout.current = true;
      fbq.event("InitiateCheckout", {
        content_ids: items.map((i) => i.productId),
        content_type: "product",
        num_items: summary.itemCount,
        value: summary.total,
        currency: "BDT",
      });
      gtmEcommerceEvent("begin_checkout", {
        currency: "BDT",
        value: summary.total,
        items: items.map((item) => ({
          item_id: item.productId,
          item_name: item.name,
          price: item.price,
          quantity: item.quantity,
          item_variant: `${item.size} / ${item.color}`,
        })),
      });
    }
  }, [isLoaded, items, summary]);

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: "" }));
    }
  };

  const handleZoneChange = (newZone: DeliveryZone) => {
    setZone(newZone);
    if (newZone === "inside_dhaka") {
      const dhakaDiv = divisions.find(
        (d) => d.name.toLowerCase() === "dhaka"
      );
      if (dhakaDiv) {
        if (selectedDivisionId === dhakaDiv.id) {
          const dhakaDist = districts.find(
            (dist) => dist.name.toLowerCase() === "dhaka"
          );
          if (dhakaDist && selectedDistrictId !== dhakaDist.id) {
            setSelectedDistrictId(dhakaDist.id);
            setSelectedUpazilaId("");
            setSelectedUnionId("");
            setUnions([]);
            setFormData((prev) => ({
              ...prev,
              division: dhakaDiv.name,
              city: dhakaDist.name,
              upazila: "",
              union: "",
            }));
          }
        } else {
          pendingAutoSelectDhakaDistrict.current = true;
          setSelectedDivisionId(dhakaDiv.id);
          setSelectedDistrictId("");
          setSelectedUpazilaId("");
          setSelectedUnionId("");
          setUpazilas([]);
          setUnions([]);
          setFormData((prev) => ({
            ...prev,
            division: dhakaDiv.name,
            city: "Dhaka",
            upazila: "",
            union: "",
          }));
        }
      }
      setErrors((prev) => ({ ...prev, division: "", city: "" }));
    } else if (formData.city.toLowerCase() === "dhaka") {
      setSelectedDistrictId("");
      setSelectedUpazilaId("");
      setSelectedUnionId("");
      setUpazilas([]);
      setUnions([]);
      setFormData((prev) => ({
        ...prev,
        city: "",
        upazila: "",
        union: "",
      }));
    }
  };

  const handleDivisionChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const divId = e.target.value;
    const divObj = divisions.find((d) => d.id === divId);
    pendingAutoSelectDhakaDistrict.current = false;

    setSelectedDivisionId(divId);
    setSelectedDistrictId("");
    setSelectedUpazilaId("");
    setSelectedUnionId("");
    setDistricts([]);
    setUpazilas([]);
    setUnions([]);

    setFormData((prev) => ({
      ...prev,
      division: divObj?.name || "",
      city: "",
      upazila: "",
      union: "",
    }));

    if (divObj && divObj.name.toLowerCase() !== "dhaka") {
      setZone("outside_dhaka");
    }

    if (errors.division) {
      setErrors((prev) => ({ ...prev, division: "" }));
    }
  };

  const handleDistrictChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const distId = e.target.value;
    const distObj = districts.find((d) => d.id === distId);

    setSelectedDistrictId(distId);
    setSelectedUpazilaId("");
    setSelectedUnionId("");
    setUpazilas([]);
    setUnions([]);

    const distName = distObj?.name || "";
    setFormData((prev) => ({
      ...prev,
      city: distName,
      upazila: "",
      union: "",
    }));

    if (distName) {
      setZone(
        distName.toLowerCase() === "dhaka" ? "inside_dhaka" : "outside_dhaka"
      );
    }

    if (errors.city) {
      setErrors((prev) => ({ ...prev, city: "" }));
    }
  };

  const handleUpazilaChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const upaId = e.target.value;
    setSelectedUpazilaId(upaId);
    setSelectedUnionId("");
    setUnions([]);

    if (upaId === DHAKA_METRO_OPTION_ID) {
      setFormData((prev) => ({
        ...prev,
        upazila: DHAKA_METRO_LABEL,
        union: "",
      }));
    } else {
      const upaObj = upazilas.find((u) => u.id === upaId);
      setFormData((prev) => ({
        ...prev,
        upazila: upaObj?.name || "",
        union: "",
      }));
    }

    if (errors.upazila) {
      setErrors((prev) => ({ ...prev, upazila: "" }));
    }
  };

  const handleUnionChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const uniId = e.target.value;
    const uniObj = unions.find((u) => u.id === uniId);
    setSelectedUnionId(uniId);
    setFormData((prev) => ({
      ...prev,
      union: uniObj?.name || "",
    }));
  };

  const validateForm = () => {
    const newErrors: { [key: string]: string } = {};

    if (!formData.fullName.trim()) {
      newErrors.fullName = "Please enter your full name";
    }

    const cleanPhone = formData.phone.replace(/[\s-]/g, "");
    if (!cleanPhone) {
      newErrors.phone = "Please enter your mobile phone number";
    } else if (!/^(\+?880|0)1[3-9]\d{8}$/.test(cleanPhone)) {
      newErrors.phone = "Enter a valid Bangladesh phone number (e.g. 017XXXXXXXX)";
    }

    const cleanEmail = formData.email.trim();
    if (!cleanEmail) {
      newErrors.email = "Please enter your email address";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      newErrors.email = "Enter a valid email address (e.g. name@gmail.com)";
    }

    if (!formData.division.trim()) {
      newErrors.division = "Please select your division";
    }

    if (!formData.city.trim()) {
      newErrors.city = "Please select or enter your district";
    }

    if (!geoFallbackMode && upazilas.length > 0 && !formData.upazila.trim()) {
      newErrors.upazila = "Please select your upazila / area";
    }

    if (!formData.address.trim()) {
      newErrors.address = "Please enter your delivery street address";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) return;
    if (items.length === 0) return;

    setIsSubmitting(true);

    try {
      const customer: CustomerInfo = {
        fullName: formData.fullName.trim(),
        phone: formData.phone.trim(),
        email: formData.email.trim() || undefined,
        address: formData.address.trim(),
        division: formData.division.trim() || undefined,
        city: formData.city.trim(),
        upazila: formData.upazila.trim() || undefined,
        union: formData.union.trim() || undefined,
        zone: zone,
        deliveryNote: formData.deliveryNote.trim() || undefined,
      };

      const order = await createOrder(customer, items);
      clearCart();
      router.push(`/order-success/${order.id}`);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to create order. Please try again.";
      setErrors({ form: message });
      setIsSubmitting(false);
    }
  };

  if (!isLoaded) {
    return (
      <div className="min-h-screen bg-[#080808] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-[#c9a227] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="min-h-screen bg-[#080808] pb-24 pt-12">
        <div className="max-w-md mx-auto text-center py-16 px-6 glass-card rounded-3xl border border-[#222222] space-y-5">
          <div className="w-20 h-20 rounded-full bg-[#161616] border border-[#2d2d2d] flex items-center justify-center mx-auto text-[#666666]">
            <ShoppingBag className="w-10 h-10" />
          </div>
          <h2 className="font-serif text-xl font-bold text-[#f8f8f6]">
            Your shopping bag is empty.
          </h2>
          <p className="text-xs text-[#888888]">
            Add pieces to your bag before checking out.
          </p>
          <Link
            href="/products"
            className="inline-flex items-center gap-2 px-8 py-3.5 bg-[#c9a227] text-black font-bold text-xs uppercase tracking-widest rounded-xl"
          >
            Explore Collection
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#080808] pb-24">
      {/* Top Banner */}
      <div className="bg-[#0e0e0e] border-b border-[#1c1c1c] py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <Breadcrumb
            items={[
              { label: "Shopping Bag", href: "/cart" },
              { label: "Guest Checkout" },
            ]}
          />
          <div className="mt-2 flex items-center justify-between">
            <h1 className="font-serif text-2xl sm:text-3xl font-bold tracking-tight text-[#f8f8f6]">
              Express Guest Checkout
            </h1>
            <div className="flex items-center gap-1.5 text-xs text-[#4ade80]">
              <Lock className="w-3.5 h-3.5" />
              <span>SSL Secured & Verified</span>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        <form onSubmit={handleSubmitOrder}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            {/* Left Column: Customer & Delivery Details Form */}
            <div className="lg:col-span-7 space-y-8">
              {/* Delivery Zone Selector */}
              <div className="glass-card rounded-2xl p-6 border border-[#242424] space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-[0.2em] text-[#e5c76b] flex items-center gap-2">
                  <Truck className="w-4 h-4 text-[#c9a227]" />
                  <span>1. Select Delivery Zone</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label
                    onClick={() => handleZoneChange("inside_dhaka")}
                    className={`cursor-pointer p-4 rounded-xl border flex flex-col justify-between transition-all ${zone === "inside_dhaka"
                        ? "bg-[#1f1f1f] border-[#c9a227] ring-1 ring-[#c9a227]"
                        : "bg-[#141414] border-[#292929] hover:border-[#444444]"
                      }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#f8f8f6]">
                        Inside Dhaka City
                      </span>
                      <span className="text-xs font-semibold text-[#e5c76b]">
                        {isFreeDelivery ? "FREE" : formatPrice(DELIVERY_CONFIG.insideDhaka)}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#888888] mt-1">
                      Estimated 24 – 48 Hours Express
                    </p>
                  </label>

                  <label
                    onClick={() => handleZoneChange("outside_dhaka")}
                    className={`cursor-pointer p-4 rounded-xl border flex flex-col justify-between transition-all ${zone === "outside_dhaka"
                        ? "bg-[#1f1f1f] border-[#c9a227] ring-1 ring-[#c9a227]"
                        : "bg-[#141414] border-[#292929] hover:border-[#444444]"
                      }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#f8f8f6]">
                        Outside Dhaka (All BD)
                      </span>
                      <span className="text-xs font-semibold text-[#e5c76b]">
                        {isFreeDelivery ? "FREE" : formatPrice(DELIVERY_CONFIG.outsideDhaka)}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#888888] mt-1">
                      Estimated 3 – 5 Business Days
                    </p>
                  </label>
                </div>
              </div>

              {/* Customer Contact & Address */}
              <div className="glass-card rounded-2xl p-6 border border-[#242424] space-y-5">
                <h3 className="text-xs font-bold uppercase tracking-[0.2em] text-[#e5c76b] flex items-center gap-2">
                  <Building className="w-4 h-4 text-[#c9a227]" />
                  <span>2. Delivery Address & Contact</span>
                </h3>

                <div className="space-y-4 text-xs">
                  {/* Full Name */}
                  <div>
                    <label className="block text-[#cccccc] font-medium mb-1.5">
                      Full Name <span className="text-[#ef4444]">*</span>
                    </label>
                    <input
                      type="text"
                      name="fullName"
                      value={formData.fullName}
                      onChange={handleInputChange}
                      placeholder="e.g. Sultan Mahmud"
                      className={`w-full bg-[#141414] border rounded-lg px-3.5 py-3 text-xs text-[#f8f8f6] placeholder-[#666666] focus:outline-none focus:border-[#c9a227] ${errors.fullName ? "border-[#ef4444]" : "border-[#2b2b2b]"
                        }`}
                    />
                    {errors.fullName && (
                      <p className="text-[11px] text-[#ef4444] mt-1">
                        {errors.fullName}
                      </p>
                    )}
                  </div>

                  {/* Phone & Email */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[#cccccc] font-medium mb-1.5">
                        Mobile Phone Number <span className="text-[#ef4444]">*</span>
                      </label>
                      <input
                        type="tel"
                        name="phone"
                        value={formData.phone}
                        onChange={handleInputChange}
                        placeholder="01XXXXXXXXX"
                        className={`w-full bg-[#141414] border rounded-lg px-3.5 py-3 text-xs text-[#f8f8f6] placeholder-[#666666] focus:outline-none focus:border-[#c9a227] ${errors.phone ? "border-[#ef4444]" : "border-[#2b2b2b]"
                          }`}
                      />
                      {errors.phone && (
                        <p className="text-[11px] text-[#ef4444] mt-1">
                          {errors.phone}
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-[#cccccc] font-medium mb-1.5">
                        Email Address <span className="text-[#ef4444]">*</span>
                      </label>
                      <input
                        type="email"
                        name="email"
                        required
                        value={formData.email}
                        onChange={handleInputChange}
                        placeholder="yourname@gmail.com"
                        className={`w-full bg-[#141414] border rounded-lg px-3.5 py-3 text-xs text-[#f8f8f6] placeholder-[#666666] focus:outline-none focus:border-[#c9a227] ${errors.email ? "border-[#ef4444]" : "border-[#2b2b2b]"
                          }`}
                      />
                      {errors.email && (
                        <p className="text-[11px] text-[#ef4444] mt-1">
                          {errors.email}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Bangladesh Location Selector (Powered by bdapis.pro.bd) */}
                  <div className="space-y-4 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#c9a227] flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5" />
                        Bangladesh Shipping Region
                      </span>
                      {geoFallbackMode && (
                        <span className="text-[10px] text-[#888888]">
                          Manual entry mode
                        </span>
                      )}
                    </div>

                    {/* Division & District */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="flex items-center justify-between text-[#cccccc] font-medium mb-1.5">
                          <span>
                            Division <span className="text-[#ef4444]">*</span>
                          </span>
                          {loadingDivisions && (
                            <Loader2 className="w-3.5 h-3.5 text-[#c9a227] animate-spin" />
                          )}
                        </label>
                        <select
                          name="division"
                          value={selectedDivisionId}
                          onChange={handleDivisionChange}
                          disabled={loadingDivisions}
                          className={`w-full bg-[#141414] border rounded-lg px-3.5 py-3 text-xs text-[#f8f8f6] focus:outline-none focus:border-[#c9a227] disabled:opacity-60 ${
                            errors.division ? "border-[#ef4444]" : "border-[#2b2b2b]"
                          }`}
                        >
                          <option value="">
                            {loadingDivisions ? "Loading divisions..." : "Select Division"}
                          </option>
                          {divisions.map((div) => (
                            <option key={div.id} value={div.id}>
                              {div.name} ({div.bn_name})
                            </option>
                          ))}
                        </select>
                        {errors.division && (
                          <p className="text-[11px] text-[#ef4444] mt-1">
                            {errors.division}
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="flex items-center justify-between text-[#cccccc] font-medium mb-1.5">
                          <span>
                            District / Zila <span className="text-[#ef4444]">*</span>
                          </span>
                          {loadingDistricts && (
                            <Loader2 className="w-3.5 h-3.5 text-[#c9a227] animate-spin" />
                          )}
                        </label>
                        {geoFallbackMode && districts.length === 0 ? (
                          <input
                            type="text"
                            name="city"
                            value={formData.city}
                            onChange={handleInputChange}
                            placeholder="Enter district (e.g. Dhaka)"
                            className={`w-full bg-[#141414] border rounded-lg px-3.5 py-3 text-xs text-[#f8f8f6] placeholder-[#666666] focus:outline-none focus:border-[#c9a227] ${
                              errors.city ? "border-[#ef4444]" : "border-[#2b2b2b]"
                            }`}
                          />
                        ) : (
                          <select
                            name="city"
                            value={selectedDistrictId}
                            onChange={handleDistrictChange}
                            disabled={!selectedDivisionId || loadingDistricts}
                            className={`w-full bg-[#141414] border rounded-lg px-3.5 py-3 text-xs text-[#f8f8f6] focus:outline-none focus:border-[#c9a227] disabled:opacity-60 ${
                              errors.city ? "border-[#ef4444]" : "border-[#2b2b2b]"
                            }`}
                          >
                            <option value="">
                              {loadingDistricts
                                ? "Loading districts..."
                                : selectedDivisionId
                                  ? "Select District"
                                  : "Select Division first"}
                            </option>
                            {districts.map((dist) => (
                              <option key={dist.id} value={dist.id}>
                                {dist.name} ({dist.bn_name})
                              </option>
                            ))}
                          </select>
                        )}
                        {errors.city && (
                          <p className="text-[11px] text-[#ef4444] mt-1">
                            {errors.city}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Upazila / Thana & Union / Area */}
                    {!geoFallbackMode && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="flex items-center justify-between text-[#cccccc] font-medium mb-1.5">
                            <span>
                              Upazila / Thana{" "}
                              {upazilas.length > 0 && (
                                <span className="text-[#ef4444]">*</span>
                              )}
                            </span>
                            {loadingUpazilas && (
                              <Loader2 className="w-3.5 h-3.5 text-[#c9a227] animate-spin" />
                            )}
                          </label>
                          <select
                            name="upazila"
                            value={selectedUpazilaId}
                            onChange={handleUpazilaChange}
                            disabled={!selectedDistrictId || loadingUpazilas}
                            className={`w-full bg-[#141414] border rounded-lg px-3.5 py-3 text-xs text-[#f8f8f6] focus:outline-none focus:border-[#c9a227] disabled:opacity-60 ${
                              errors.upazila ? "border-[#ef4444]" : "border-[#2b2b2b]"
                            }`}
                          >
                            <option value="">
                              {loadingUpazilas
                                ? "Loading upazilas..."
                                : selectedDistrictId
                                  ? "Select Upazila / Thana"
                                  : "Select District first"}
                            </option>
                            {formData.city.toLowerCase() === "dhaka" && (
                              <option value={DHAKA_METRO_OPTION_ID}>
                                {DHAKA_METRO_LABEL} (ঢাকা সিটি)
                              </option>
                            )}
                            {upazilas.map((upa) => (
                              <option key={upa.id} value={upa.id}>
                                {upa.name} ({upa.bn_name})
                              </option>
                            ))}
                          </select>
                          {errors.upazila && (
                            <p className="text-[11px] text-[#ef4444] mt-1">
                              {errors.upazila}
                            </p>
                          )}
                        </div>

                        <div>
                          <label className="flex items-center justify-between text-[#cccccc] font-medium mb-1.5">
                            <span>Union / Ward (Optional)</span>
                            {loadingUnions && (
                              <Loader2 className="w-3.5 h-3.5 text-[#c9a227] animate-spin" />
                            )}
                          </label>
                          <select
                            name="union"
                            value={selectedUnionId}
                            onChange={handleUnionChange}
                            disabled={
                              !selectedUpazilaId ||
                              selectedUpazilaId === DHAKA_METRO_OPTION_ID ||
                              loadingUnions ||
                              unions.length === 0
                            }
                            className="w-full bg-[#141414] border border-[#2b2b2b] rounded-lg px-3.5 py-3 text-xs text-[#f8f8f6] focus:outline-none focus:border-[#c9a227] disabled:opacity-60"
                          >
                            <option value="">
                              {loadingUnions
                                ? "Loading unions..."
                                : selectedUpazilaId === DHAKA_METRO_OPTION_ID
                                  ? "Specify area/thana below"
                                  : !selectedUpazilaId
                                    ? "Select Upazila first"
                                    : unions.length === 0
                                      ? "No unions available (Optional)"
                                      : "Select Union (Optional)"}
                            </option>
                            {unions.map((uni) => (
                              <option key={uni.id} value={uni.id}>
                                {uni.name} ({uni.bn_name})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Street Address */}
                  <div>
                    <label className="block text-[#cccccc] font-medium mb-1.5">
                      Detailed Street Address <span className="text-[#ef4444]">*</span>
                    </label>
                    <textarea
                      rows={2}
                      name="address"
                      value={formData.address}
                      onChange={handleInputChange}
                      placeholder="House number, Road name/number, Area / Sector"
                      className={`w-full bg-[#141414] border rounded-lg px-3.5 py-2.5 text-xs text-[#f8f8f6] placeholder-[#666666] focus:outline-none focus:border-[#c9a227] ${errors.address ? "border-[#ef4444]" : "border-[#2b2b2b]"
                        }`}
                    />
                    {errors.address && (
                      <p className="text-[11px] text-[#ef4444] mt-1">
                        {errors.address}
                      </p>
                    )}
                  </div>

                  {/* Delivery Note (Full Width) */}
                  <div>
                    <label className="block text-[#cccccc] font-medium mb-1.5">
                      Special Delivery Instructions (Optional)
                    </label>
                    <input
                      type="text"
                      name="deliveryNote"
                      value={formData.deliveryNote}
                      onChange={handleInputChange}
                      placeholder="e.g. Please call before delivery, leave with security"
                      className="w-full bg-[#141414] border border-[#2b2b2b] rounded-lg px-3.5 py-3 text-xs text-[#f8f8f6] placeholder-[#666666] focus:outline-none focus:border-[#c9a227]"
                    />
                  </div>
                </div>
              </div>

              {/* Payment Method Section */}
              <div className="glass-card rounded-2xl p-6 border border-[#242424] space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-[0.2em] text-[#e5c76b] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#c9a227]" />
                  <span>3. Payment Method</span>
                </h3>

                <div className="p-4 rounded-xl border border-[#c9a227] bg-[#1a1a1a] flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[#c9a227] flex-shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-[#f8f8f6]">
                      Cash on Delivery (COD)
                    </p>
                    <p className="text-[11px] text-[#a0a0a0] leading-relaxed">
                      Pay securely with cash when your parcel is delivered to your
                      doorstep. You may inspect the outer package before paying.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Order Review & Confirmation CTA */}
            <div className="lg:col-span-5 space-y-6">
              <div className="glass-card rounded-2xl p-6 border border-[#242424] space-y-5 sticky top-24">
                <h3 className="font-serif text-lg font-bold text-[#f8f8f6] pb-3 border-b border-[#202020]">
                  Your Order Items ({summary.itemCount})
                </h3>

                {/* Items preview list */}
                <div className="max-h-64 overflow-y-auto divide-y divide-[#202020] pr-1 space-y-2">
                  {items.map((item) => (
                    <div key={item.id} className="pt-2 first:pt-0 flex gap-3">
                      <div className="relative w-14 h-16 rounded bg-[#161616] overflow-hidden flex-shrink-0 border border-[#292929]">
                        <Image
                          src={item.image}
                          alt={item.name}
                          fill
                          sizes="56px"
                          className="object-cover"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-[#f8f8f6] truncate">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-[#888888]">
                          Size: {item.size} • {item.color} • Qty: {item.quantity}
                        </p>
                        <p className="text-xs font-bold text-[#e5c76b] mt-0.5">
                          {formatPrice(item.price * item.quantity)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Price Breakdown */}
                <div className="space-y-2.5 pt-4 border-t border-[#202020] text-xs">
                  <div className="flex justify-between text-[#888888]">
                    <span>Subtotal</span>
                    <span className="text-[#f8f8f6] font-medium">
                      {formatPrice(summary.subtotal)}
                    </span>
                  </div>

                  <div className="flex justify-between text-[#888888]">
                    <span>Delivery Fee ({zone === "inside_dhaka" ? "Inside Dhaka" : "Outside Dhaka"})</span>
                    <span>
                      {currentDeliveryFee === 0 ? (
                        <span className="text-[#e5c76b] font-bold">FREE</span>
                      ) : (
                        formatPrice(currentDeliveryFee)
                      )}
                    </span>
                  </div>

                  <div className="pt-3 border-t border-[#202020] flex justify-between items-baseline">
                    <span className="text-sm font-bold text-[#f8f8f6]">
                      Grand Total (Payable upon delivery)
                    </span>
                    <span className="font-serif text-2xl font-bold text-[#e5c76b]">
                      {formatPrice(currentTotal)}
                    </span>
                  </div>
                </div>

                {errors.form && (
                  <div className="p-3 bg-[#ef4444]/15 border border-[#ef4444]/30 rounded-lg flex items-center gap-2 text-[#ef4444] text-xs">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    <span>{errors.form}</span>
                  </div>
                )}

                {/* Submit Order Button */}
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-4 px-6 bg-gradient-to-r from-[#c9a227] via-[#e5c76b] to-[#c9a227] text-black font-bold text-xs uppercase tracking-[0.2em] rounded-xl hover:brightness-110 active:scale-[0.98] transition-all flex items-center justify-center gap-2 shadow-xl shadow-[#c9a227]/15 disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? (
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
                      <span>Placing Order...</span>
                    </div>
                  ) : (
                    <>
                      <span>Confirm Order (Cash on Delivery)</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                {/* Order Confirmation Notice */}
                <div className="p-3 bg-[#c9a227]/10 border border-[#c9a227]/25 rounded-xl flex items-start gap-2.5 text-[11px] text-[#e5c76b] text-left leading-relaxed">
                  <ShieldCheck className="w-4 h-4 text-[#c9a227] flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-[#f8f8f6]">Phone & WhatsApp Confirmation</p>
                    <p className="text-[#a0a0a0] text-[10px] mt-0.5 leading-relaxed">
                      After submitting your order, our representative will call you for final confirmation. You will also get an instant 1-click button to send your order receipt directly to our WhatsApp (01886-957897).
                    </p>
                  </div>
                </div>

                <div className="text-[11px] text-center text-[#666666] space-y-1">
                  <p>✓ No advance payment or card required.</p>
                  <p>✓ 7-Day size exchange guaranteed.</p>
                </div>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
