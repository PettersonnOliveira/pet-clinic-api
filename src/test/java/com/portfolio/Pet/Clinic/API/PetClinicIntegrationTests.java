package com.portfolio.Pet.Clinic.API;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.portfolio.Pet.Clinic.API.Entities.User;
import com.portfolio.Pet.Clinic.API.Repositories.PetRepository;
import com.portfolio.Pet.Clinic.API.Repositories.OwnerRepository;
import com.portfolio.Pet.Clinic.API.Repositories.UserRepository;
import com.portfolio.Pet.Clinic.API.security.Role;
import jakarta.servlet.Filter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import static org.hamcrest.Matchers.hasSize;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
class PetClinicIntegrationTests {

    @Autowired
    private WebApplicationContext context;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private OwnerRepository ownerRepository;

    @Autowired
    private PetRepository petRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    @Qualifier("springSecurityFilterChain")
    private Filter springSecurityFilterChain;

    private MockMvc mockMvc;
    private final ObjectMapper objectMapper = new ObjectMapper();

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders
                .webAppContextSetup(context)
                .addFilters(springSecurityFilterChain)
                .build();

        petRepository.deleteAll();
        ownerRepository.deleteAll();
        userRepository.deleteAll();
    }

    private String registerAndLogin(String username, String email, String password) throws Exception {
        String registerBody = objectMapper.writeValueAsString(
                new RegisterPayload(username, email, password));

        mockMvc.perform(post("/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(registerBody))
                .andExpect(status().isCreated());

        return loginAndGetToken(username, password);
    }

    private String loginAndGetToken(String username, String password) throws Exception {
        String loginBody = objectMapper.writeValueAsString(new LoginPayload(username, password));

        MvcResult result = mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(loginBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andReturn();

        JsonNode json = objectMapper.readTree(result.getResponse().getContentAsString());
        String token = json.get("token").asText();
        assertNotNull(token);
        assertFalse(token.isBlank());
        return token;
    }

    private long createOwner(String token, String name, String email, String phone) throws Exception {
        String body = objectMapper.writeValueAsString(new OwnerPayload(name, email, phone));
        MvcResult result = mockMvc.perform(post("/owners")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andReturn();

        return objectMapper.readTree(result.getResponse().getContentAsString()).get("id").asLong();
    }

    private long createPet(String token, String name, String species, String breed, int age, long ownerId) throws Exception {
        String body = objectMapper.writeValueAsString(new PetPayload(name, species, breed, age, ownerId));
        MvcResult result = mockMvc.perform(post("/pets")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andReturn();

        return objectMapper.readTree(result.getResponse().getContentAsString()).get("id").asLong();
    }

    @Test
    void healthEndpointShouldBePublic() throws Exception {
        mockMvc.perform(get("/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"));
    }

    @Test
    void shouldRegisterAndLoginReturningValidJwt() throws Exception {
        String token = registerAndLogin("alice", "alice@example.com", "secret123");

        mockMvc.perform(get("/pets")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());
    }

    @Test
    void shouldRejectMissingInvalidAndTamperedTokensWith401() throws Exception {
        mockMvc.perform(get("/pets"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/pets")
                        .header("Authorization", "Bearer token.invalido.aqui"))
                .andExpect(status().isUnauthorized());

        String validToken = registerAndLogin("bob", "bob@example.com", "secret123");
        String tamperedToken = validToken.substring(0, validToken.length() - 4) + "XXXX";

        mockMvc.perform(get("/pets")
                        .header("Authorization", "Bearer " + tamperedToken))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void shouldBlockAdminDeleteForCommonUserAndAllowForAdmin() throws Exception {
        String userToken = registerAndLogin("carol", "carol@example.com", "secret123");
        long ownerId = createOwner(userToken, "Carol Tutor", "carol.tutor@example.com", "11999999999");
        long petId = createPet(userToken, "Rex", "Cachorro", "SRD", 4, ownerId);

        mockMvc.perform(delete("/pets/" + petId)
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(delete("/owners/" + ownerId)
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isForbidden());

        User admin = new User("admin_test", passwordEncoder.encode("admin123"), Role.ADMIN);
        admin.setEmail("admin.test@example.com");
        userRepository.save(admin);

        String adminToken = loginAndGetToken("admin_test", "admin123");

        mockMvc.perform(delete("/pets/" + petId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isNoContent());

        mockMvc.perform(delete("/owners/" + ownerId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isNoContent());
    }

    @Test
    void shouldIsolateOwnersAndPetsBetweenDistinctUsers() throws Exception {
        String tokenUserA = registerAndLogin("userA", "usera@example.com", "secret123");
        String tokenUserB = registerAndLogin("userB", "userb@example.com", "secret123");

        long ownerAId = createOwner(tokenUserA, "Tutor A", "tutora@example.com", "11911111111");
        long petAId = createPet(tokenUserA, "Thor", "Cachorro", "Labrador", 3, ownerAId);

        // User B nao ve os registros de User A na listagem
        mockMvc.perform(get("/owners")
                        .header("Authorization", "Bearer " + tokenUserB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        mockMvc.perform(get("/pets")
                        .header("Authorization", "Bearer " + tokenUserB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        // User B recebe 403 ao tentar acessar ou modificar os recursos de User A
        mockMvc.perform(get("/owners/" + ownerAId)
                        .header("Authorization", "Bearer " + tokenUserB))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/pets/" + petAId)
                        .header("Authorization", "Bearer " + tokenUserB))
                .andExpect(status().isForbidden());

        String updatePetBody = objectMapper.writeValueAsString(
                new PetUpdatePayload(petAId, "Hack", "Gato", "Persa", 2));
        mockMvc.perform(put("/pets/" + petAId)
                        .header("Authorization", "Bearer " + tokenUserB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(updatePetBody))
                .andExpect(status().isForbidden());

        String petForOtherOwner = objectMapper.writeValueAsString(
                new PetPayload("Invasor", "Gato", "SRD", 1, ownerAId));
        mockMvc.perform(post("/pets")
                        .header("Authorization", "Bearer " + tokenUserB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(petForOtherOwner))
                .andExpect(status().isForbidden());
    }

    @Test
    void shouldEnforceDomainBusinessRules() throws Exception {
        String token = registerAndLogin("dave", "dave@example.com", "secret123");

        // 1. E-mail duplicado ao cadastrar tutor -> 409 Conflict
        long ownerId = createOwner(token, "Dave", "dave.owner@example.com", "11922222222");
        String duplicateOwner = objectMapper.writeValueAsString(
                new OwnerPayload("Outro Dave", "dave.owner@example.com", "11933333333"));
        mockMvc.perform(post("/owners")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(duplicateOwner))
                .andExpect(status().isConflict());

        // 2. Cadastrar pet com owner inexistente -> 404 Not Found
        String missingOwnerPet = objectMapper.writeValueAsString(
                new PetPayload("Bolinha", "Gato", "SRD", 2, 999999L));
        mockMvc.perform(post("/pets")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(missingOwnerPet))
                .andExpect(status().isNotFound());

        // 3. Validacao de entrada (idade negativa / nome vazio) -> 400 Bad Request
        String invalidPet = objectMapper.writeValueAsString(
                new PetPayload("", "Cachorro", "Poodle", -1, ownerId));
        mockMvc.perform(post("/pets")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(invalidPet))
                .andExpect(status().isBadRequest());

        // 4. Fluxo valido de criacao e atualizacao de Pet pelo proprio dono -> 200 OK
        long petId = createPet(token, "Mel", "Cachorro", "Poodle", 5, ownerId);
        String validUpdate = objectMapper.writeValueAsString(
                new PetUpdatePayload(petId, "Mel Atualizada", "Cachorro", "Poodle", 6));
        mockMvc.perform(put("/pets/" + petId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validUpdate))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Mel Atualizada"))
                .andExpect(jsonPath("$.age").value(6));
    }

    private record RegisterPayload(String username, String email, String password) {}
    private record LoginPayload(String username, String password) {}
    private record OwnerPayload(String name, String email, String phone) {}
    private record PetPayload(String name, String species, String breed, Integer age, Long ownerId) {}
    private record PetUpdatePayload(Long id, String name, String species, String breed, Integer age) {}
}
