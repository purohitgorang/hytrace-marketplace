const { expect } = require("chai");
const { ethers } = require("hardhat");

async function signAttestation(
  certifierSigner,
  contractAddress,
  chainId,
  params
) {
  const domain = {
    name: "HyTraceGreenHydrogenCredit",
    version: "1",
    chainId,
    verifyingContract: contractAddress,
  };

  const types = {
    CreditAttestation: [
      { name: "producer", type: "address" },
      { name: "facilityIdHash", type: "bytes32" },
      { name: "energySourceHash", type: "bytes32" },
      { name: "mwhProduced", type: "uint256" },
      { name: "kgHydrogen", type: "uint256" },
      { name: "productionDate", type: "uint256" },
      { name: "batchHash", type: "bytes32" },
      { name: "deadline", type: "uint256" },
    ],
  };

  const value = {
    producer: params.producer,
    facilityIdHash: ethers.keccak256(ethers.toUtf8Bytes(params.facilityId)),
    energySourceHash: ethers.keccak256(ethers.toUtf8Bytes(params.energySource)),
    mwhProduced: params.mwhProduced,
    kgHydrogen: params.kgHydrogen,
    productionDate: params.productionDate,
    batchHash: params.batchHash,
    deadline: params.deadline,
  };

  return certifierSigner.signTypedData(domain, types, value);
}

describe("HyTrace GreenHydrogenCredit & GHCMarketplace", function () {
  async function deployFixture() {
    const [admin, certifier, producer, buyer, attacker] = await ethers.getSigners();
    const CreditFactory = await ethers.getContractFactory("GreenHydrogenCredit");
    const credit = await CreditFactory.deploy(certifier.address);
    await credit.waitForDeployment();

    const MarketplaceFactory = await ethers.getContractFactory("GHCMarketplace");
    const marketplace = await MarketplaceFactory.deploy(await credit.getAddress());
    await marketplace.waitForDeployment();

    const network = await ethers.provider.getNetwork();
    return { admin, certifier, producer, buyer, attacker, credit, marketplace, chainId: network.chainId };
  }

  it("mints verified credit via EIP-712 certifier attestation and blocks duplicate batch replay", async function () {
    const { certifier, producer, credit, chainId } = await deployFixture();
    const batchHash = ethers.keccak256(ethers.toUtf8Bytes("KUTCH-SOLAR-01-BATCH-1"));
    const deadline = Math.floor(Date.now() / 1000) + 3600;
    const params = {
      producer: producer.address,
      facilityId: "KUTCH-SOLAR-01",
      energySource: "Solar",
      mwhProduced: 55n,
      kgHydrogen: 1000n,
      productionDate: 1733700000n,
      batchHash,
      deadline,
    };

    const sig = await signAttestation(certifier, await credit.getAddress(), chainId, params);

    await expect(
      credit
        .connect(producer)
        .certifyAndIssueCredit(
          params.producer,
          params.facilityId,
          params.energySource,
          params.mwhProduced,
          params.kgHydrogen,
          params.productionDate,
          params.batchHash,
          params.deadline,
          sig
        )
    )
      .to.emit(credit, "CreditIssued")
      .withArgs(1n, producer.address, certifier.address, batchHash, "KUTCH-SOLAR-01", "Solar", 55n, 1000n);

    expect(await credit.ownerOf(1n)).to.equal(producer.address);
    expect(await credit.usedBatchHashes(batchHash)).to.equal(true);

    // Same batchHash replay must fail even with a fresh signature
    await expect(
      credit
        .connect(producer)
        .certifyAndIssueCredit(
          params.producer,
          params.facilityId,
          params.energySource,
          params.mwhProduced,
          params.kgHydrogen,
          params.productionDate,
          params.batchHash,
          params.deadline,
          sig
        )
    ).to.be.revertedWithCustomError(credit, "DuplicateBatchAttestation");
  });

  it("rejects unauthorized certifier signatures", async function () {
    const { attacker, producer, credit, chainId } = await deployFixture();
    const batchHash = ethers.keccak256(ethers.toUtf8Bytes("FAKE-BATCH-99"));
    const deadline = Math.floor(Date.now() / 1000) + 3600;
    const params = {
      producer: producer.address,
      facilityId: "FAKE-PLANT",
      energySource: "Solar",
      mwhProduced: 10n,
      kgHydrogen: 200n,
      productionDate: 1733700000n,
      batchHash,
      deadline,
    };

    const badSig = await signAttestation(attacker, await credit.getAddress(), chainId, params);
    await expect(
      credit
        .connect(producer)
        .certifyAndIssueCredit(
          params.producer,
          params.facilityId,
          params.energySource,
          params.mwhProduced,
          params.kgHydrogen,
          params.productionDate,
          params.batchHash,
          params.deadline,
          badSig
        )
    ).to.be.revertedWithCustomError(credit, "UnauthorizedCertifier");
  });

  it("executes listCredit and buyCredit atomically with ETH settlement", async function () {
    const { certifier, producer, buyer, credit, marketplace, chainId } = await deployFixture();
    const batchHash = ethers.keccak256(ethers.toUtf8Bytes("WIND-BATCH-02"));
    const deadline = Math.floor(Date.now() / 1000) + 3600;
    const params = {
      producer: producer.address,
      facilityId: "GUJARAT-WIND-04",
      energySource: "Wind",
      mwhProduced: 52n,
      kgHydrogen: 1000n,
      productionDate: 1733700000n,
      batchHash,
      deadline,
    };
    const sig = await signAttestation(certifier, await credit.getAddress(), chainId, params);
    await credit
      .connect(producer)
      .certifyAndIssueCredit(
        params.producer,
        params.facilityId,
        params.energySource,
        params.mwhProduced,
        params.kgHydrogen,
        params.productionDate,
        params.batchHash,
        params.deadline,
        sig
      );

    const priceWei = ethers.parseEther("0.15");
    await expect(
      marketplace.connect(producer).listCredit(1n, priceWei)
    ).to.be.revertedWithCustomError(marketplace, "MarketplaceNotApproved");

    await credit.connect(producer).approve(await marketplace.getAddress(), 1n);
    await expect(marketplace.connect(producer).listCredit(1n, priceWei))
      .to.emit(marketplace, "CreditListed")
      .withArgs(1n, producer.address, priceWei);

    await expect(
      marketplace.connect(buyer).buyCredit(1n, { value: ethers.parseEther("0.10") })
    ).to.be.revertedWithCustomError(marketplace, "IncorrectPaymentAmount");

    const producerBefore = await ethers.provider.getBalance(producer.address);
    await expect(marketplace.connect(buyer).buyCredit(1n, { value: priceWei }))
      .to.emit(marketplace, "CreditSold")
      .withArgs(1n, producer.address, buyer.address, priceWei);
    const producerAfter = await ethers.provider.getBalance(producer.address);

    expect(producerAfter - producerBefore).to.equal(priceWei);
    expect(await credit.ownerOf(1n)).to.equal(buyer.address);

    // Double purchase of already sold listing fails
    await expect(
      marketplace.connect(buyer).buyCredit(1n, { value: priceWei })
    ).to.be.revertedWithCustomError(marketplace, "ListingNotActive");
  });

  it("permanently locks transfers and marketplace listings once retired", async function () {
    const { certifier, producer, buyer, attacker, credit, marketplace, chainId } = await deployFixture();
    const batchHash = ethers.keccak256(ethers.toUtf8Bytes("HYDRO-BATCH-03"));
    const deadline = Math.floor(Date.now() / 1000) + 3600;
    const sig = await signAttestation(certifier, await credit.getAddress(), chainId, {
      producer: producer.address,
      facilityId: "NARMADA-HYDRO-02",
      energySource: "Hydro",
      mwhProduced: 54n,
      kgHydrogen: 1000n,
      productionDate: 1733700000n,
      batchHash,
      deadline,
    });

    await credit
      .connect(producer)
      .certifyAndIssueCredit(
        producer.address,
        "NARMADA-HYDRO-02",
        "Hydro",
        54n,
        1000n,
        1733700000n,
        batchHash,
        deadline,
        sig
      );

    await credit.connect(producer).approve(await marketplace.getAddress(), 1n);
    await marketplace.connect(producer).listCredit(1n, ethers.parseEther("0.2"));
    await marketplace.connect(buyer).buyCredit(1n, { value: ethers.parseEther("0.2") });

    await expect(
      credit.connect(buyer).retireCredit(1n, "Bharat Green Steel Ltd.")
    )
      .to.emit(credit, "CreditRetired")
      .withArgs(1n, buyer.address, "Bharat Green Steel Ltd.");

    const details = await credit.creditDetails(1n);
    expect(details.isRetired).to.equal(true);
    expect(details.retiredByEntity).to.equal("Bharat Green Steel Ltd.");

    // Cannot transfer retired token
    await expect(
      credit.connect(buyer).transferFrom(buyer.address, attacker.address, 1n)
    ).to.be.revertedWithCustomError(credit, "CreditAlreadyRetired");

    // Cannot re-list retired token
    await credit.connect(buyer).approve(await marketplace.getAddress(), 1n);
    await expect(
      marketplace.connect(buyer).listCredit(1n, ethers.parseEther("0.5"))
    ).to.be.revertedWithCustomError(marketplace, "CannotListRetiredCredit");
  });
});
